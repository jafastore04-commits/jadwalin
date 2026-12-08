import { broadcastToUser } from './realtimeHub.ts';

const telegramTargetsByUser = new Map<string, string>();

export function registerUserTelegramTarget(uid: string, telegramHandle: string): void {
  const cleaned = telegramHandle.trim();
  if (/^-?\d+$/.test(cleaned)) {
    telegramTargetsByUser.set(uid, cleaned);
  } else {
    telegramTargetsByUser.delete(uid);
  }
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

  return { sent, failed };
}
