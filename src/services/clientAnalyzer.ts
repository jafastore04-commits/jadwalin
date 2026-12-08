import type {
  AgendaType,
  AnalyzedIncomingResult,
  FilterRule,
  MessageCategory,
  MessageSentiment,
  NotificationSource,
  PriorityLevel,
} from '../types/monitoring';

interface LocalIncomingInput {
  source: NotificationSource;
  externalId: string;
  sender: string;
  senderHandle: string;
  subject: string;
  body: string;
  receivedAtIso: string;
}

const DEFAULT_SCHEDULE_KEYWORDS = [
  'interview',
  'wawancara',
  'online test',
  'psikotes',
  'assessment',
  'technical test',
  'hackerrank',
  'codility',
  'meeting',
  'google meet',
  'zoom',
  'undangan',
  'jadwal',
];

function extractMeetingLink(text: string): string {
  const urlMatch = text.match(/https?:\/\/[^\s<>"')]+/i);
  return urlMatch ? urlMatch[0].slice(0, 480) : '';
}

function inferScheduleWindow(text: string, referenceIso: string): {
  hasExplicitTimeOrDate: boolean;
  startIso: string;
  endIso: string;
} {
  const baseDate = Number.isNaN(Date.parse(referenceIso)) ? new Date() : new Date(referenceIso);
  const lower = text.toLowerCase();

  let target = new Date(baseDate.getTime());
  let matchedDate = false;

  if (/\b(besok|tomorrow)\b/i.test(lower)) {
    target.setDate(target.getDate() + 1);
    matchedDate = true;
  } else if (/\b(lusa)\b/i.test(lower)) {
    target.setDate(target.getDate() + 2);
    matchedDate = true;
  } else {
    const isoDate = text.match(/\b(20\d{2})-(\d{2})-(\d{2})\b/);
    if (isoDate) {
      target = new Date(Number(isoDate[1]), Number(isoDate[2]) - 1, Number(isoDate[3]), 9, 0, 0, 0);
      matchedDate = true;
    }
  }

  let matchedTime = false;
  const timeMatch = text.match(/(?:pukul|jam|at|@)?\s*\b([01]?\d|2[0-3])[:.]([0-5]\d)\s*(?:wib|wita|wit|am|pm)?\b/i);
  if (timeMatch) {
    let hours = Number(timeMatch[1]);
    const minutes = Number(timeMatch[2]);
    if (/pm\b/i.test(timeMatch[0]) && hours < 12) {
      hours += 12;
    }
    target.setHours(hours, minutes, 0, 0);
    matchedTime = true;
  } else {
    target.setHours(9, 0, 0, 0);
  }

  const end = new Date(target.getTime() + 60 * 60 * 1000);
  return {
    hasExplicitTimeOrDate: matchedDate || matchedTime,
    startIso: target.toISOString(),
    endIso: end.toISOString(),
  };
}

function inferCategory(text: string, fallback: MessageCategory): MessageCategory {
  const lower = text.toLowerCase();
  if (/(interview|wawancara|hrd|user interview|technical interview)/.test(lower)) {
    return 'interview';
  }
  if (/(online test|psikotes|assessment|hackerrank|codility|coding test|tes online)/.test(lower)) {
    return 'online_test';
  }
  if (/(meeting|rapat|google meet|zoom|teams|sync)/.test(lower)) {
    return 'meeting';
  }
  if (/(urgent|mendesak|penting|segera|deadline)/.test(lower)) {
    return 'urgent';
  }
  return fallback;
}

function inferSentiment(
  text: string,
  category: MessageCategory,
  priority: PriorityLevel
): MessageSentiment {
  if (
    category === 'urgent' ||
    /(urgent|mendesak|segera|deadline|batas waktu|hari ini|terakhir|wajib konfirmasi|reschedule|pembatalan|penting)/.test(
      text
    )
  ) {
    return 'urgent';
  }
  if (
    /(selamat|lolos|berhasil|diterima|offering|job offer|congratulations|passed|shortlisted|lanjut ke tahap|terpilih|undangan interview)/.test(
      text
    )
  ) {
    return 'positive';
  }
  if (priority === 'high' && category === 'online_test') {
    return 'urgent';
  }
  return 'neutral';
}

export function analyzeMessageLocally(
  message: LocalIncomingInput,
  rules: FilterRule[],
  referenceIso: string
): AnalyzedIncomingResult {
  const combined = `${message.subject}\n${message.body}\n${message.sender}`.toLowerCase();

  const activeRules = rules.filter(
    (r) =>
      r.isActive &&
      (r.channel === 'both' ||
        (r.channel === 'email' && message.source === 'gmail') ||
        (r.channel === 'telegram' && message.source === 'telegram'))
  );

  let matchedRule: FilterRule | null = null;
  for (const rule of activeRules) {
    const hit = rule.keywords.some((kw) => kw.trim() && combined.includes(kw.trim().toLowerCase()));
    if (hit) {
      matchedRule = rule;
      break;
    }
  }

  const defaultHit = DEFAULT_SCHEDULE_KEYWORDS.some((kw) => combined.includes(kw));
  const category = inferCategory(combined, matchedRule?.category ?? 'general');
  const link = extractMeetingLink(message.body);
  const { hasExplicitTimeOrDate, startIso, endIso } = inferScheduleWindow(
    `${message.subject}\n${message.body}`,
    referenceIso
  );

  const isScheduleCategory =
    category === 'interview' || category === 'online_test' || category === 'meeting';
  const hasSchedule = Boolean(
    isScheduleCategory && (hasExplicitTimeOrDate || Boolean(link) || defaultHit)
  );
  const matchesFilter = Boolean(matchedRule || hasSchedule || defaultHit);
  const priority: PriorityLevel = matchedRule?.priority ?? (hasSchedule ? 'high' : 'medium');
  const sentiment = inferSentiment(combined, category, priority);

  const agendaType: AgendaType =
    category === 'interview' || category === 'online_test' ? category : 'meeting';

  return {
    matchesFilter,
    matchedRule: matchedRule?.name || (hasSchedule ? 'Jadwal Terdeteksi Otomatis' : 'Filter Utama'),
    category,
    priority,
    sentiment,
    hasSchedule,
    agenda: hasSchedule
      ? {
          title: (message.subject || 'Agenda Terjadwal').slice(0, 240),
          companyOrHost: (message.sender || 'Eksternal').slice(0, 160),
          agendaType,
          startIso,
          endIso,
          locationOrLink: link,
          notes: message.body.slice(0, 320),
        }
      : null,
  };
}

export function generateDigestSummaryLocally(
  agendas: Array<{
    title: string;
    companyOrHost: string;
    agendaType: string;
    startIso: string;
    locationOrLink: string;
    notes: string;
  }>,
  digestDate: string
): string {
  if (agendas.length === 0) {
    return `Rekap Jadwal Pukul 21:00 (${digestDate}): Tidak ada jadwal interview, tes online, atau meeting baru yang teridentifikasi hari ini. Pemantauan 24/7 tetap aktif.`;
  }

  const interviewCount = agendas.filter((a) => a.agendaType === 'interview').length;
  const testCount = agendas.filter((a) => a.agendaType === 'online_test').length;
  const meetingCount = agendas.filter((a) => a.agendaType === 'meeting').length;

  const sorted = [...agendas].sort(
    (a, b) => new Date(a.startIso).getTime() - new Date(b.startIso).getTime()
  );
  const nextAgenda = sorted[0];
  const nextTime = (() => {
    try {
      return new Intl.DateTimeFormat('id-ID', {
        day: '2-digit',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
      }).format(new Date(nextAgenda.startIso));
    } catch {
      return nextAgenda.startIso;
    }
  })();

  return [
    `Rekap Jadwal Pukul 21:00 (${digestDate}): Teridentifikasi ${agendas.length} agenda penting (${interviewCount} interview kerja, ${testCount} tes online, dan ${meetingCount} meeting).`,
    `Agenda terdekat adalah "${nextAgenda.title}" bersama ${nextAgenda.companyOrHost} pada ${nextTime}.`,
    `Pastikan tautan pertemuan/tes, koneksi internet, serta dokumen pendukung telah disiapkan dan disinkronkan ke Google Calendar.`,
  ].join(' ');
}
