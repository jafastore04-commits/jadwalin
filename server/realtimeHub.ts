import type { Server as HttpServer } from 'http';
import { WebSocket, WebSocketServer } from 'ws';
import { verifyFirebaseIdToken } from './authMiddleware.ts';

export type RealtimeEventType =
  | 'connection:ready'
  | 'notification:new'
  | 'agenda:extracted'
  | 'digest:due'
  | 'reminder:due';

export interface RealtimeEventPayload<T = unknown> {
  type: RealtimeEventType;
  timestamp: string;
  data: T;
}

const clientsByUid = new Map<string, Set<WebSocket>>();

export function initRealtimeHub(server: HttpServer): WebSocketServer {
  // Use noServer: true so we only handle upgrades for /ws and never interfere with Vite HMR upgrades
  const wss = new WebSocketServer({ noServer: true });

  server.on('upgrade', (req, socket, head) => {
    const pathname = new URL(req.url || '/', 'http://localhost').pathname;
    if (pathname !== '/ws') {
      return;
    }

    wss.handleUpgrade(req, socket, head, (ws) => {
      wss.emit('connection', ws, req);
    });
  });

  wss.on('connection', async (socket, req) => {
    const url = new URL(req.url || '/ws', 'http://localhost');
    const token = url.searchParams.get('token') || '';

    const user = await verifyFirebaseIdToken(token);
    if (!user || !user.emailVerified) {
      socket.close(4001, 'Unauthorized');
      return;
    }

    const uid = user.uid;
    if (!clientsByUid.has(uid)) {
      clientsByUid.set(uid, new Set());
    }
    clientsByUid.get(uid)!.add(socket);

    const readyEvent: RealtimeEventPayload = {
      type: 'connection:ready',
      timestamp: new Date().toISOString(),
      data: { uid, email: user.email },
    };
    socket.send(JSON.stringify(readyEvent));

    socket.on('close', () => {
      const set = clientsByUid.get(uid);
      if (set) {
        set.delete(socket);
        if (set.size === 0) {
          clientsByUid.delete(uid);
        }
      }
    });
  });

  return wss;
}

export function broadcastToUser<T>(uid: string, type: RealtimeEventType, data: T): number {
  const sockets = clientsByUid.get(uid);
  if (!sockets || sockets.size === 0) return 0;

  const payload = JSON.stringify({
    type,
    timestamp: new Date().toISOString(),
    data,
  } satisfies RealtimeEventPayload<T>);

  let delivered = 0;
  for (const ws of sockets) {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(payload);
      delivered += 1;
    }
  }
  return delivered;
}

export function getConnectedUserIds(): string[] {
  return Array.from(clientsByUid.keys());
}
