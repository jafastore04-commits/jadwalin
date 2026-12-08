import { useEffect, useRef, useState } from 'react';
import type { AnalyzedIncomingResult, NotificationSource } from '../types/monitoring';
import { getFirebaseIdToken } from '../services/firebase';

export interface RealtimeIncomingPayload {
  source: NotificationSource;
  externalId: string;
  sender: string;
  senderHandle: string;
  subject: string;
  snippet: string;
  receivedAtIso: string;
  analysis: AnalyzedIncomingResult;
}

export interface RealtimeDigestDuePayload {
  digestDate: string;
  triggeredAtIso: string;
}

export interface RealtimeReminderPayload {
  title: string;
  body: string;
  tag?: string;
  url?: string;
}

interface UseRealtimeSocketOptions {
  enabled: boolean;
  onIncomingNotification: (payload: RealtimeIncomingPayload) => void;
  onDigestDue: (payload: RealtimeDigestDuePayload) => void;
  onReminderDue?: (payload: RealtimeReminderPayload) => void;
}

export function useRealtimeSocket({
  enabled,
  onIncomingNotification,
  onDigestDue,
  onReminderDue,
}: UseRealtimeSocketOptions) {
  const [connected, setConnected] = useState(false);
  const notifCbRef = useRef(onIncomingNotification);
  const digestCbRef = useRef(onDigestDue);
  const reminderCbRef = useRef(onReminderDue);

  notifCbRef.current = onIncomingNotification;
  digestCbRef.current = onDigestDue;
  reminderCbRef.current = onReminderDue;

  useEffect(() => {
    if (!enabled) {
      setConnected(false);
      return;
    }

    let ws: WebSocket | null = null;
    let reconnectTimer: number | null = null;
    let disposed = false;

    const connect = async () => {
      if (disposed) return;
      const idToken = await getFirebaseIdToken().catch(() => null);
      if (!idToken || disposed) return;

      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const wsUrl = `${protocol}//${window.location.host}/ws?token=${encodeURIComponent(idToken)}`;
      ws = new WebSocket(wsUrl);

      ws.onopen = () => {
        if (!disposed) setConnected(true);
      };

      ws.onmessage = (event) => {
        try {
          const parsed = JSON.parse(event.data) as {
            type: string;
            data: unknown;
          };
          if (parsed.type === 'notification:new') {
            notifCbRef.current(parsed.data as RealtimeIncomingPayload);
          } else if (parsed.type === 'digest:due') {
            digestCbRef.current(parsed.data as RealtimeDigestDuePayload);
          } else if (parsed.type === 'reminder:due') {
            reminderCbRef.current?.(parsed.data as RealtimeReminderPayload);
          }
        } catch {
          // Ignore malformed frame
        }
      };

      ws.onclose = () => {
        if (!disposed) {
          setConnected(false);
          reconnectTimer = window.setTimeout(connect, 5000);
        }
      };

      ws.onerror = () => {
        ws?.close();
      };
    };

    void connect();

    return () => {
      disposed = true;
      setConnected(false);
      if (reconnectTimer !== null) {
        window.clearTimeout(reconnectTimer);
      }
      ws?.close();
    };
  }, [enabled]);

  return { connected };
}
