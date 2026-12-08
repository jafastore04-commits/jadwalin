import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

export interface FilterRuleInput {
  name: string;
  channel: 'email' | 'telegram' | 'both';
  keywords: string[];
  category: 'interview' | 'meeting' | 'online_test' | 'urgent' | 'general';
  priority: 'high' | 'medium' | 'low';
  isActive: boolean;
}

export interface IncomingMessageInput {
  source: 'gmail' | 'telegram';
  externalId: string;
  sender: string;
  senderHandle: string;
  subject: string;
  body: string;
  receivedAtIso: string;
}

export type MessageSentiment = 'positive' | 'neutral' | 'urgent';

export interface AnalyzedMessageResult {
  matchesFilter: boolean;
  matchedRule: string;
  category: 'interview' | 'meeting' | 'online_test' | 'urgent' | 'general';
  priority: 'high' | 'medium' | 'low';
  sentiment: MessageSentiment;
  hasSchedule: boolean;
  agenda: {
    title: string;
    companyOrHost: string;
    agendaType: 'interview' | 'meeting' | 'online_test';
    startIso: string;
    endIso: string;
    locationOrLink: string;
    notes: string;
  } | null;
}

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in server environment');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export async function analyzeIncomingMessage(
  message: IncomingMessageInput,
  rules: FilterRuleInput[],
  referenceIso: string
): Promise<AnalyzedMessageResult> {
  const ai = getGeminiClient();

  const activeRules = rules.filter(
    (r) =>
      r.isActive &&
      (r.channel === 'both' ||
        (r.channel === 'email' && message.source === 'gmail') ||
        (r.channel === 'telegram' && message.source === 'telegram'))
  );

  const prompt = [
    `Analyze this incoming ${message.source.toUpperCase()} message for a user who monitors important notifications 24/7, especially job-seeker agendas (interviews, online tests, meetings).`,
    `Reference current timestamp (ISO 8601): ${referenceIso}`,
    `Active filter rules: ${JSON.stringify(activeRules)}`,
    `Message sender: ${message.sender} (${message.senderHandle})`,
    `Message subject/title: ${message.subject}`,
    `Message received at: ${message.receivedAtIso}`,
    `Message content:\n${message.body.slice(0, 4000)}`,
    ``,
    `Instructions:`,
    `1. Determine if this message matches any active filter rule OR clearly contains an important job application update, meeting invitation, interview invitation, or online assessment/test.`,
    `2. Categorize into one of: interview, meeting, online_test, urgent, general.`,
    `3. Analyze message sentiment and urgency into one of: positive (congratulations, lolos seleksi, offering, warm interview invite), neutral (informational notice, routine meeting), or urgent (tight deadline, reschedule, immediate confirmation/action needed today).`,
    `4. Determine if there is an actionable date/time schedule (hasSchedule=true) for a meeting, interview, or online test.`,
    `5. If hasSchedule=true, extract startIso and endIso in valid ISO 8601 format with timezone offset (infer 60 minutes duration if end time is missing; if only a date is mentioned without time, default to 09:00 local time +07:00). Extract locationOrLink (Zoom/Google Meet/Hackerrank/Codility URL or physical address) and concise preparation notes in Indonesian.`,
  ].join('\n');

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: prompt,
    config: {
      systemInstruction:
        'You are an accurate executive inbox analyst for Indonesian job seekers and professionals. Return strict JSON adhering to the schema.',
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          matchesFilter: { type: Type.BOOLEAN },
          matchedRule: { type: Type.STRING },
          category: {
            type: Type.STRING,
            enum: ['interview', 'meeting', 'online_test', 'urgent', 'general'],
          },
          priority: {
            type: Type.STRING,
            enum: ['high', 'medium', 'low'],
          },
          sentiment: {
            type: Type.STRING,
            enum: ['positive', 'neutral', 'urgent'],
          },
          hasSchedule: { type: Type.BOOLEAN },
          title: { type: Type.STRING },
          companyOrHost: { type: Type.STRING },
          agendaType: {
            type: Type.STRING,
            enum: ['interview', 'meeting', 'online_test'],
          },
          startIso: { type: Type.STRING },
          endIso: { type: Type.STRING },
          locationOrLink: { type: Type.STRING },
          notes: { type: Type.STRING },
        },
        required: ['matchesFilter', 'matchedRule', 'category', 'priority', 'sentiment', 'hasSchedule'],
      },
    },
  });

  const parsed = JSON.parse((response.text ?? '{}').trim()) as {
    matchesFilter?: boolean;
    matchedRule?: string;
    category?: 'interview' | 'meeting' | 'online_test' | 'urgent' | 'general';
    priority?: 'high' | 'medium' | 'low';
    sentiment?: MessageSentiment;
    hasSchedule?: boolean;
    title?: string;
    companyOrHost?: string;
    agendaType?: 'interview' | 'meeting' | 'online_test';
    startIso?: string;
    endIso?: string;
    locationOrLink?: string;
    notes?: string;
  };

  const hasSchedule = Boolean(parsed.hasSchedule && parsed.startIso);
  const resolvedPriority = parsed.priority ?? (hasSchedule ? 'high' : 'medium');
  const resolvedSentiment: MessageSentiment =
    parsed.sentiment === 'positive' || parsed.sentiment === 'neutral' || parsed.sentiment === 'urgent'
      ? parsed.sentiment
      : parsed.category === 'urgent' || resolvedPriority === 'high'
        ? 'urgent'
        : 'neutral';

  return {
    matchesFilter: Boolean(parsed.matchesFilter || hasSchedule),
    matchedRule: (parsed.matchedRule || 'Jadwal Terdeteksi').slice(0, 100),
    category: parsed.category ?? 'general',
    priority: resolvedPriority,
    sentiment: resolvedSentiment,
    hasSchedule,
    agenda: hasSchedule
      ? {
          title: (parsed.title || message.subject || 'Agenda Terjadwal').slice(0, 240),
          companyOrHost: (parsed.companyOrHost || message.sender || 'Eksternal').slice(0, 160),
          agendaType:
            parsed.agendaType ??
            (parsed.category === 'interview' || parsed.category === 'online_test'
              ? parsed.category
              : 'meeting'),
          startIso: parsed.startIso!,
          endIso:
            parsed.endIso ||
            new Date(new Date(parsed.startIso!).getTime() + 60 * 60 * 1000).toISOString(),
          locationOrLink: (parsed.locationOrLink || '').slice(0, 500),
          notes: (parsed.notes || message.body.slice(0, 300)).slice(0, 1500),
        }
      : null,
  };
}

export async function generateNightlyDigestSummary(
  agendas: Array<{
    title: string;
    companyOrHost: string;
    agendaType: string;
    startIso: string;
    locationOrLink: string;
    notes: string;
  }>,
  digestDate: string
): Promise<string> {
  if (agendas.length === 0) {
    return `Rekap Jadwal Pukul 21:00 (${digestDate}): Tidak ada jadwal interview, tes online, atau meeting baru yang teridentifikasi hari ini. Pemantauan 24/7 tetap aktif.`;
  }

  const ai = getGeminiClient();
  const prompt = [
    `Buatkan ringkasan catatan jadwal malam pukul 21:00 dalam bahasa Indonesia yang ringkas, jelas, dan mudah dibaca untuk tanggal ${digestDate}.`,
    `Daftar agenda yang teridentifikasi dari Email dan Telegram:`,
    JSON.stringify(agendas, null, 2),
    `Berikan ringkasan eksekutif (maksimal 4-5 kalimat) yang menyoroti agenda paling mendesak, jumlah interview/tes online/meeting, serta pengingat persiapan penting (link/dokumen/waktu). Jangan gunakan format markdown code block.`,
  ].join('\n');

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: prompt,
    config: {
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
    },
  });

  return (response.text ?? '').trim().slice(0, 2900);
}
