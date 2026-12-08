import { sendPushNotificationToUser } from './pushService.ts';
import { broadcastToUser } from './realtimeHub.ts';

interface UserMonitorConfig {
  uid: string;
  digestHour: number;
  digestMinute: number;
  timezone: string;
  lastDigestDateSent: string | null;
}

const monitoredUsers = new Map<string, UserMonitorConfig>();

function getLocalClockParts(timezone: string): { dateStr: string; hour: number; minute: number } {
  try {
    const now = new Date();
    const formatter = new Intl.DateTimeFormat('en-CA', {
      timeZone: timezone || 'Asia/Jakarta',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
    const parts = formatter.formatToParts(now);
    const get = (type: string) => parts.find((p) => p.type === type)?.value || '00';
    const dateStr = `${get('year')}-${get('month')}-${get('day')}`;
    const hour = Number(get('hour')) % 24;
    const minute = Number(get('minute'));
    return { dateStr, hour, minute };
  } catch {
    const now = new Date();
    return {
      dateStr: now.toISOString().slice(0, 10),
      hour: now.getHours(),
      minute: now.getMinutes(),
    };
  }
}

export function registerMonitorSchedule(config: Omit<UserMonitorConfig, 'lastDigestDateSent'>): void {
  const existing = monitoredUsers.get(config.uid);
  monitoredUsers.set(config.uid, {
    ...config,
    lastDigestDateSent: existing?.lastDigestDateSent ?? null,
  });
}

let schedulerHandle: NodeJS.Timeout | null = null;

export function startDigestScheduler(): void {
  if (schedulerHandle) return;

  schedulerHandle = setInterval(async () => {
    for (const user of monitoredUsers.values()) {
      const { dateStr, hour, minute } = getLocalClockParts(user.timezone);
      if (
        hour === user.digestHour &&
        minute === user.digestMinute &&
        user.lastDigestDateSent !== dateStr
      ) {
        user.lastDigestDateSent = dateStr;
        broadcastToUser(user.uid, 'digest:due', {
          digestDate: dateStr,
          triggeredAtIso: new Date().toISOString(),
        });
        await sendPushNotificationToUser(user.uid, {
          title: 'Catatan Jadwal Malam (21:00)',
          body: 'Rekap agenda meeting, interview, dan tes online Anda siap ditinjau dan diunduh sebagai PDF.',
          tag: `digest-${dateStr}`,
          url: '/?tab=digest',
        });
      }
    }
  }, 30_000);
}
