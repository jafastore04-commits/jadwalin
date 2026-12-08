import crypto from 'crypto';
import type { Request, Response } from 'express';
import type { AuthenticatedRequest } from './authMiddleware.ts';
import { analyzeIncomingMessage, type FilterRuleInput } from './geminiService.ts';
import { findUserIdsForTelegramSender, sendPushNotificationToUser } from './pushService.ts';
import { broadcastToUser } from './realtimeHub.ts';

interface TelegramMessageObject {
  message_id?: number;
  date?: number;
  text?: string;
  caption?: string;
  from?: {
    id?: number;
    first_name?: string;
    last_name?: string;
    username?: string;
  };
  chat?: {
    id?: number;
    title?: string;
    username?: string;
    type?: string;
  };
}

interface TelegramUpdate {
  update_id: number;
  message?: TelegramMessageObject;
  channel_post?: TelegramMessageObject;
}

async function processTelegramUpdate(
  update: TelegramUpdate,
  explicitUid?: string
): Promise<void> {
  const msg = update.message || update.channel_post;
  const text = msg?.text || msg?.caption;
  if (!msg || !text) return;

  const fullName = [msg.from?.first_name, msg.from?.last_name].filter(Boolean).join(' ').trim();
  const senderName = fullName || msg.chat?.title || msg.from?.username || 'Telegram User';
  const senderHandle = msg.from?.username
    ? `@${msg.from.username}`
    : msg.chat?.username
      ? `@${msg.chat.username}`
      : msg.chat?.id
        ? `Chat ${msg.chat.id}`
        : 'Telegram';

  const externalId = `tg-${update.update_id}-${msg.message_id || Date.now()}`;
  const receivedAtIso = msg.date
    ? new Date(msg.date * 1000).toISOString()
    : new Date().toISOString();

  const targetUids = explicitUid
    ? [explicitUid]
    : findUserIdsForTelegramSender([
        msg.chat?.id !== undefined ? String(msg.chat.id) : undefined,
        msg.from?.id !== undefined ? String(msg.from.id) : undefined,
        msg.from?.username,
        msg.chat?.username,
      ]);

  if (targetUids.length === 0) {
    return;
  }

  for (const uid of targetUids) {
    const analysis = await analyzeIncomingMessage(
      {
        source: 'telegram',
        externalId,
        sender: senderName.slice(0, 200),
        senderHandle: senderHandle.slice(0, 200),
        subject: `Telegram: ${senderName.slice(0, 140)}`,
        body: text.slice(0, 4000),
        receivedAtIso,
      },
      [],
      new Date().toISOString()
    ).catch(() => null);

    if (analysis?.matchesFilter) {
      broadcastToUser(uid, 'notification:new', {
        source: 'telegram',
        externalId,
        sender: senderName.slice(0, 200),
        senderHandle: senderHandle.slice(0, 200),
        subject: `Telegram: ${senderName.slice(0, 140)}`,
        snippet: text.slice(0, 900),
        receivedAtIso,
        analysis,
      });

      await sendPushNotificationToUser(uid, {
        title: analysis.hasSchedule
          ? `Agenda Telegram: ${analysis.agenda?.companyOrHost || senderName}`
          : `Telegram: ${senderName}`,
        body: analysis.agenda?.title || text.slice(0, 140),
        tag: externalId,
        url: '/',
      });
    }
  }
}

// Direct Telegram Bot Webhook (supports per-user /:uid or ?uid= routing directly from web UI)
export async function handleTelegramWebhook(req: Request, res: Response): Promise<void> {
  const rawUid =
    (typeof req.params?.uid === 'string' && req.params.uid) ||
    (typeof req.query?.uid === 'string' && req.query.uid) ||
    '';
  const safeUid = /^[a-zA-Z0-9_-]{1,128}$/.test(rawUid.trim()) ? rawUid.trim() : undefined;

  const update = req.body as TelegramUpdate;
  if (update && typeof update.update_id === 'number') {
    await processTelegramUpdate(update, safeUid);
  }
  res.status(200).json({ ok: true });
}

export async function handleTelegramStatus(_req: AuthenticatedRequest, res: Response): Promise<void> {
  const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
  if (!token) {
    res.json({ botConfigured: false, botUsername: null });
    return;
  }

  try {
    const resp = await fetch(`https://api.telegram.org/bot${token}/getMe`);
    if (!resp.ok) {
      res.json({ botConfigured: true, botUsername: null });
      return;
    }
    const json = (await resp.json()) as { ok?: boolean; result?: { username?: string } };
    res.json({
      botConfigured: Boolean(json.ok),
      botUsername: json.result?.username ? `@${json.result.username}` : null,
    });
  } catch {
    res.json({ botConfigured: true, botUsername: null });
  }
}

export async function handleAuthenticatedTelegramIngest(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  const uid = req.user?.uid;
  if (!uid) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }

  const { sender, senderHandle, body, rules } = req.body as {
    sender?: string;
    senderHandle?: string;
    body?: string;
    rules?: FilterRuleInput[];
  };

  if (!sender || !body || typeof sender !== 'string' || typeof body !== 'string') {
    res.status(400).json({ error: 'Pengirim dan isi pesan Telegram wajib diisi' });
    return;
  }

  const externalId = `tg-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
  const receivedAtIso = new Date().toISOString();

  const analysis = await analyzeIncomingMessage(
    {
      source: 'telegram',
      externalId,
      sender: sender.slice(0, 200),
      senderHandle: (senderHandle || '').slice(0, 200),
      subject: `Telegram: ${sender.slice(0, 160)}`,
      body: body.slice(0, 4000),
      receivedAtIso,
    },
    Array.isArray(rules) ? rules : [],
    receivedAtIso
  );

  const payload = {
    source: 'telegram' as const,
    externalId,
    sender: sender.slice(0, 200),
    senderHandle: (senderHandle || '').slice(0, 200),
    subject: `Telegram: ${sender.slice(0, 160)}`,
    snippet: body.slice(0, 900),
    receivedAtIso,
    analysis,
  };

  if (analysis.matchesFilter) {
    broadcastToUser(uid, 'notification:new', payload);
    if (analysis.priority === 'high' || analysis.hasSchedule) {
      await sendPushNotificationToUser(uid, {
        title: analysis.hasSchedule
          ? `Jadwal Telegram (${analysis.agenda?.agendaType === 'online_test' ? 'Tes Online' : analysis.agenda?.agendaType === 'interview' ? 'Interview' : 'Meeting'})`
          : `Telegram Penting: ${sender.slice(0, 60)}`,
        body: analysis.agenda?.title || body.slice(0, 140),
        tag: externalId,
        url: '/',
      });
    }
  }

  res.status(200).json(payload);
}

let pollingStarted = false;

export function startTelegramBotPolling(): void {
  const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
  if (!token || pollingStarted) return;
  pollingStarted = true;

  let offset = 0;

  const poll = async () => {
    try {
      const resp = await fetch(
        `https://api.telegram.org/bot${token}/getUpdates?offset=${offset}&timeout=25`,
        { signal: AbortSignal.timeout(30_000) }
      );
      if (resp.ok) {
        const json = (await resp.json()) as {
          ok?: boolean;
          result?: TelegramUpdate[];
        };
        for (const upd of json.result ?? []) {
          offset = Math.max(offset, upd.update_id + 1);
          await processTelegramUpdate(upd);
        }
      }
    } catch {
      // Transient network errors will retry cleanly on next cycle
    } finally {
      setTimeout(() => void poll(), 1500);
    }
  };

  void poll();
}
