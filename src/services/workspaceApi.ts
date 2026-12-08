import type { AgendaItem, CalendarEventSummary } from '../types/monitoring';

export interface GmailParsedMessage {
  externalId: string;
  sender: string;
  senderHandle: string;
  subject: string;
  body: string;
  receivedAtIso: string;
}

function decodeBase64Url(encoded: string): string {
  try {
    const normalized = encoded.replace(/-/g, '+').replace(/_/g, '/');
    const binary = atob(normalized);
    const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
    return new TextDecoder().decode(bytes);
  } catch {
    return '';
  }
}

interface GmailPayloadPart {
  mimeType?: string;
  body?: { data?: string };
  parts?: GmailPayloadPart[];
}

function extractBodyText(payload?: GmailPayloadPart): string {
  if (!payload) return '';
  if (payload.mimeType === 'text/plain' && payload.body?.data) {
    return decodeBase64Url(payload.body.data);
  }
  if (Array.isArray(payload.parts)) {
    for (const part of payload.parts) {
      const found = extractBodyText(part);
      if (found) return found;
    }
  }
  if (payload.body?.data) {
    const html = decodeBase64Url(payload.body.data);
    return html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  }
  return '';
}

function parseSender(rawFrom: string): { name: string; email: string } {
  const match = rawFrom.match(/^(.*?)\s*<([^>]+)>$/);
  if (match) {
    return {
      name: match[1].replace(/^"|"$/g, '').trim() || match[2].trim(),
      email: match[2].trim(),
    };
  }
  return { name: rawFrom.trim(), email: rawFrom.trim() };
}

export async function fetchRecentGmailMessages(
  accessToken: string,
  maxResults = 10
): Promise<GmailParsedMessage[]> {
  const listUrl = new URL('https://gmail.googleapis.com/gmail/v1/users/me/messages');
  listUrl.searchParams.set('maxResults', String(maxResults));
  listUrl.searchParams.set('q', 'in:inbox');

  const listRes = await fetch(listUrl.toString(), {
    headers: { Authorization: `Bearer ${accessToken}` },
  });

  if (!listRes.ok) {
    const errText = await listRes.text();
    throw new Error(`Gmail API error (${listRes.status}): ${errText}`);
  }

  const listJson = (await listRes.json()) as {
    messages?: Array<{ id: string }>;
  };

  const ids = listJson.messages ?? [];
  if (ids.length === 0) return [];

  const detailed = await Promise.all(
    ids.map(async ({ id }) => {
      const msgRes = await fetch(
        `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(id)}?format=full`,
        {
          headers: { Authorization: `Bearer ${accessToken}` },
        }
      );
      if (!msgRes.ok) return null;
      const msgJson = (await msgRes.json()) as {
        id: string;
        internalDate?: string;
        snippet?: string;
        payload?: GmailPayloadPart & {
          headers?: Array<{ name: string; value: string }>;
        };
      };

      const headers = msgJson.payload?.headers ?? [];
      const getHeader = (name: string) =>
        headers.find((h) => h.name.toLowerCase() === name.toLowerCase())?.value || '';

      const fromRaw = getHeader('From') || 'Unknown Sender';
      const { name, email } = parseSender(fromRaw);
      const subject = getHeader('Subject') || '(Tanpa Subjek)';
      const bodyText = extractBodyText(msgJson.payload) || msgJson.snippet || '';
      const receivedAtIso = msgJson.internalDate
        ? new Date(Number(msgJson.internalDate)).toISOString()
        : new Date().toISOString();

      return {
        externalId: msgJson.id,
        sender: name,
        senderHandle: email,
        subject,
        body: bodyText.slice(0, 4000),
        receivedAtIso,
      } satisfies GmailParsedMessage;
    })
  );

  return detailed.filter((item): item is GmailParsedMessage => item !== null);
}

export async function listUpcomingCalendarEvents(
  accessToken: string,
  maxResults = 15
): Promise<CalendarEventSummary[]> {
  const url = new URL('https://www.googleapis.com/calendar/v3/calendars/primary/events');
  url.searchParams.set('maxResults', String(maxResults));
  url.searchParams.set('singleEvents', 'true');
  url.searchParams.set('orderBy', 'startTime');
  url.searchParams.set('timeMin', new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString());

  const res = await fetch(url.toString(), {
    headers: { Authorization: `Bearer ${accessToken}` },
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Google Calendar API error (${res.status}): ${errText}`);
  }

  const json = (await res.json()) as {
    items?: Array<{
      id: string;
      summary?: string;
      location?: string;
      htmlLink?: string;
      start?: { dateTime?: string; date?: string };
      end?: { dateTime?: string; date?: string };
    }>;
  };

  return (json.items ?? []).map((ev) => ({
    id: ev.id,
    summary: ev.summary || '(Agenda Kalender)',
    startIso: ev.start?.dateTime || ev.start?.date || '',
    endIso: ev.end?.dateTime || ev.end?.date || '',
    location: ev.location,
    htmlLink: ev.htmlLink,
  }));
}

export async function createGoogleCalendarEvent(
  accessToken: string,
  agenda: AgendaItem
): Promise<{ id: string; htmlLink?: string }> {
  const typeLabel =
    agenda.agendaType === 'interview'
      ? '[Interview]'
      : agenda.agendaType === 'online_test'
        ? '[Tes Online]'
        : '[Meeting]';

  const body = {
    summary: `${typeLabel} ${agenda.title}`,
    location: agenda.locationOrLink || undefined,
    description: [
      `Penyelenggara: ${agenda.companyOrHost}`,
      `Sumber: ${agenda.source.toUpperCase()}`,
      agenda.locationOrLink ? `Tautan/Lokasi: ${agenda.locationOrLink}` : '',
      agenda.notes ? `\nCatatan:\n${agenda.notes}` : '',
    ]
      .filter(Boolean)
      .join('\n'),
    start: {
      dateTime: new Date(agenda.startIso).toISOString(),
    },
    end: {
      dateTime: new Date(agenda.endIso).toISOString(),
    },
    reminders: {
      useDefault: false,
      overrides: [
        { method: 'popup', minutes: 60 },
        { method: 'popup', minutes: 15 },
      ],
    },
  };

  const res = await fetch(
    'https://www.googleapis.com/calendar/v3/calendars/primary/events',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    }
  );

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Gagal menyinkronkan ke Google Calendar (${res.status}): ${errText}`);
  }

  const created = (await res.json()) as { id: string; htmlLink?: string };
  return created;
}
