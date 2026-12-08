import dns from 'dns/promises';
import net from 'net';
import { broadcastToUser } from './realtimeHub.ts';

const telegramTargetsByUser = new Map<string, string>();
const telegramHandlesByUser = new Map<string, string>();
const webhookUrlsByUser = new Map<string, string>();

export function registerUserTelegramTarget(uid: string, telegramHandle: string): void {
  const cleaned = telegramHandle.trim();
  if (!cleaned) {
    telegramTargetsByUser.delete(uid);
    telegramHandlesByUser.delete(uid);
    return;
  }

  telegramHandlesByUser.set(uid, cleaned.replace(/^@/, '').toLowerCase());

  if (/^-?\d+$/.test(cleaned)) {
    telegramTargetsByUser.set(uid, cleaned);
  } else {
    telegramTargetsByUser.delete(uid);
  }
}

export function registerUserWebhookUrl(uid: string, webhookUrl: string): void {
  const cleaned = webhookUrl.trim();
  if (!cleaned) {
    webhookUrlsByUser.delete(uid);
    return;
  }
  webhookUrlsByUser.set(uid, cleaned.slice(0, 500));
}

function isPrivateOrLocalIp(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const parts = ip.split('.').map(Number);
    if (parts.length !== 4 || parts.some((n) => Number.isNaN(n))) return true;
    const [a, b] = parts;
    if (a === 10 || a === 127 || a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    return false;
  }
  if (net.isIPv6(ip)) {
    const lower = ip.toLowerCase();
    if (
      lower === '::1' ||
      lower === '::' ||
      lower.startsWith('fe80:') ||
      lower.startsWith('fc') ||
      lower.startsWith('fd')
    ) {
      return true;
    }
    if (lower.startsWith('::ffff:')) {
      return isPrivateOrLocalIp(lower.slice(7));
    }
    return false;
  }
  return true;
}

export async function validatePublicWebhookUrl(rawUrl: string): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error('Format URL webhook tidak valid.');
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('URL webhook harus menggunakan protokol http:// atau https://.');
  }

  const hostname = parsed.hostname.toLowerCase();
  if (
    hostname === 'localhost' ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.internal') ||
    hostname === 'metadata.google.internal'
  ) {
    throw new Error('URL webhook tidak boleh mengarah ke jaringan lokal atau internal.');
  }

  if (net.isIP(hostname)) {
    if (isPrivateOrLocalIp(hostname)) {
      throw new Error('Alamat IP lokal atau privat tidak diizinkan untuk webhook.');
    }
    return parsed;
  }

  const resolved = await dns.lookup(hostname, { all: true }).catch(() => []);
  if (resolved.length === 0) {
    throw new Error('Domain webhook tidak dapat dijangkau.');
  }
  for (const entry of resolved) {
    if (isPrivateOrLocalIp(entry.address)) {
      throw new Error('Domain webhook mengarah ke alamat IP privat atau lokal.');
    }
  }

  return parsed;
}

export async function dispatchWebhookPayload(
  rawUrl: string,
  payload: {
    event: string;
    title: string;
    body: string;
    tag?: string;
    url?: string;
  }
): Promise<{ ok: boolean; status?: number; error?: string }> {
  try {
    const safeUrl = await validatePublicWebhookUrl(rawUrl);
    const resp = await fetch(safeUrl.toString(), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      redirect: 'manual',
      signal: AbortSignal.timeout(5000),
      body: JSON.stringify({
        source: 'jadwalin',
        event: payload.event,
        title: payload.title,
        text: `${payload.title}\n${payload.body}`,
        content: `${payload.title}\n${payload.body}`,
        body: payload.body,
        timestamp: new Date().toISOString(),
      }),
    });

    if (!resp.ok && resp.status >= 400) {
      return { ok: false, status: resp.status, error: `Webhook merespons HTTP ${resp.status}` };
    }
    return { ok: true, status: resp.status };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Gagal mengirim payload ke webhook.',
    };
  }
}

export function findUserIdsForTelegramSender(candidates: Array<string | undefined>): string[] {
  const normalized = new Set(
    candidates
      .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
      .map((v) => v.trim().replace(/^@/, '').toLowerCase())
  );
  if (normalized.size === 0) return [];

  const matchedUids: string[] = [];
  for (const [uid, handle] of telegramHandlesByUser.entries()) {
    if (normalized.has(handle)) {
      matchedUids.push(uid);
    }
  }
  return matchedUids;
}

export async function sendPushNotificationToUser(
  uid: string,
  payload: {
    title: string;
    body: string;
    tag?: string;
    url?: string;
  }
): Promise<{ sent: number; failed: number }> {
  let sent = 0;
  let failed = 0;

  // 1. Real-time push via authenticated WebSocket stream -> triggers browser/PWA Notification API
  const wsDelivered = broadcastToUser(uid, 'reminder:due', payload);
  sent += wsDelivered;

  // 2. Optional direct Telegram Bot push alert when TELEGRAM_BOT_TOKEN & numeric Chat ID are set (no VAPID needed)
  const botToken = process.env.TELEGRAM_BOT_TOKEN?.trim();
  const chatId = telegramTargetsByUser.get(uid);
  if (botToken && chatId) {
    try {
      const resp = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: chatId,
          text: `${payload.title}\n\n${payload.body}`,
        }),
      });
      if (resp.ok) {
        sent += 1;
      } else {
        failed += 1;
      }
    } catch {
      failed += 1;
    }
  }

  // 3. Optional user-configured Webhook URL saved directly inside the web dashboard
  const webhookUrl = webhookUrlsByUser.get(uid);
  if (webhookUrl) {
    const res = await dispatchWebhookPayload(webhookUrl, {
      event: 'jadwalin:notification',
      ...payload,
    });
    if (res.ok) {
      sent += 1;
    } else {
      failed += 1;
    }
  }

  return { sent, failed };
}
