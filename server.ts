import 'dotenv/config';
import express from 'express';
import http from 'http';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import { requireAuth, type AuthenticatedRequest } from './server/authMiddleware.ts';
import {
  analyzeIncomingMessage,
  generateNightlyDigestSummary,
  type FilterRuleInput,
  type IncomingMessageInput,
} from './server/geminiService.ts';
import { registerUserTelegramTarget, sendPushNotificationToUser } from './server/pushService.ts';
import { broadcastToUser, initRealtimeHub } from './server/realtimeHub.ts';
import { registerMonitorSchedule, startDigestScheduler } from './server/scheduler.ts';
import {
  handleAuthenticatedTelegramIngest,
  handleTelegramStatus,
  handleTelegramWebhook,
  startTelegramBotPolling,
} from './server/telegramService.ts';

async function bootstrap() {
  const app = express();
  const port = 3000;

  app.use((req, res, next) => {
    const allowedOrigin = process.env.CORS_ORIGIN?.trim() || '*';
    res.setHeader('Access-Control-Allow-Origin', allowedOrigin);
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type,Authorization,X-Firebase-Id-Token');
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, timestamp: new Date().toISOString() });
  });

  // Telegram Bot Webhook (tanpa verifikasi token challenge)
  app.post('/api/webhooks/telegram', handleTelegramWebhook);

  // Telegram Bot status & authenticated ingest
  app.get('/api/telegram/status', requireAuth, handleTelegramStatus);
  app.post('/api/telegram/ingest', requireAuth, handleAuthenticatedTelegramIngest);

  // Test notification trigger (WebSocket -> Browser/PWA Notification + optional Telegram)
  app.post('/api/push/test', requireAuth, async (req: AuthenticatedRequest, res) => {
    const uid = req.user!.uid;
    const { title, body } = req.body as { title?: string; body?: string };
    const result = await sendPushNotificationToUser(uid, {
      title: (title || 'Pengingat Jadwalin').slice(0, 80),
      body: (body || 'Notifikasi aktif untuk memantau email & Telegram 24/7.').slice(0, 180),
      tag: `test-${Date.now()}`,
      url: '/',
    });
    res.json(result);
  });

  app.post('/api/monitor/register', requireAuth, (req: AuthenticatedRequest, res) => {
    const uid = req.user!.uid;
    const { digestHour, digestMinute, timezone, telegramHandle } = req.body as {
      digestHour?: number;
      digestMinute?: number;
      timezone?: string;
      telegramHandle?: string;
    };
    if (typeof telegramHandle === 'string') {
      registerUserTelegramTarget(uid, telegramHandle);
    }
    registerMonitorSchedule({
      uid,
      digestHour: typeof digestHour === 'number' && digestHour >= 0 && digestHour <= 23 ? digestHour : 21,
      digestMinute:
        typeof digestMinute === 'number' && digestMinute >= 0 && digestMinute <= 59 ? digestMinute : 0,
      timezone: typeof timezone === 'string' && timezone.length > 0 ? timezone : 'Asia/Jakarta',
    });
    res.json({ registered: true });
  });

  app.post('/api/ai/analyze-message', requireAuth, async (req: AuthenticatedRequest, res) => {
    const uid = req.user!.uid;
    try {
      const { message, rules } = req.body as {
        message?: IncomingMessageInput;
        rules?: FilterRuleInput[];
      };
      if (!message?.source || !message?.subject) {
        res.status(400).json({ error: 'Invalid message payload' });
        return;
      }

      const analysis = await analyzeIncomingMessage(
        message,
        Array.isArray(rules) ? rules : [],
        new Date().toISOString()
      );

      if (analysis.matchesFilter) {
        broadcastToUser(uid, 'notification:new', {
          ...message,
          analysis,
        });
        if (analysis.hasSchedule || analysis.priority === 'high') {
          await sendPushNotificationToUser(uid, {
            title: analysis.hasSchedule
              ? `Agenda Terdeteksi: ${analysis.agenda?.companyOrHost || message.sender}`
              : `Notifikasi Penting (${message.source.toUpperCase()})`,
            body: analysis.agenda?.title || message.subject.slice(0, 140),
            tag: message.externalId,
            url: '/',
          });
        }
      }

      res.json(analysis);
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Failed to analyze message';
      res.status(500).json({ error: msg });
    }
  });

  app.post('/api/ai/generate-digest', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const { agendas, digestDate } = req.body as {
        agendas?: Array<{
          title: string;
          companyOrHost: string;
          agendaType: string;
          startIso: string;
          locationOrLink: string;
          notes: string;
        }>;
        digestDate?: string;
      };
      const summaryText = await generateNightlyDigestSummary(
        Array.isArray(agendas) ? agendas : [],
        digestDate || new Date().toISOString().slice(0, 10)
      );
      res.json({ summaryText });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Failed to generate digest';
      res.status(500).json({ error: msg });
    }
  });

  const server = http.createServer(app);
  initRealtimeHub(server);
  startDigestScheduler();
  startTelegramBotPolling();

  if (process.env.NODE_ENV !== 'production') {
    const disableHmr =
      process.env.DISABLE_HMR === 'true' ||
      (Boolean(process.env.APP_URL) && process.env.DISABLE_HMR !== 'false');
    if (disableHmr) {
      process.env.DISABLE_HMR = 'true';
    }
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: disableHmr ? false : { server },
        ws: { server },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  server.listen(port, '0.0.0.0', () => {
    console.log(`Jadwalin server listening on http://0.0.0.0:${port}`);
  });
}

bootstrap();
