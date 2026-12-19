import crypto from 'node:crypto';
import cors from 'cors';
import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import { z } from 'zod';
import { db } from './lib/db.js';
import { integrationRouter } from './routers/integration.js';
import { newsletterRouter } from './routers/newsletter.js';
import { subscribersRouter } from './routers/subscribers.js';

const app = express();
const apiRouter = express.Router();

const corsOriginsRaw = (process.env.CORS_ORIGINS || '*').trim();
const corsOrigin =
  corsOriginsRaw === '*'
    ? true
    : corsOriginsRaw
        .split(',')
        .map((o) => o.trim())
        .filter(Boolean);

app.use(
  cors({
    origin: corsOrigin,
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['*'],
  })
);
app.use(express.json({ limit: '2mb' }));

// Root overview so port 3000 returns a clean 200 status.
app.get('/', (_req: Request, res: Response) => {
  res.json({
    service: 'bvm-newsletter-api',
    status: 'ok',
    health: '/api/',
    endpoints: [
      'GET /api/',
      'GET /api/status',
      'POST /api/status',
      'POST /api/newsletter/build',
      'GET /api/newsletter/current',
      'GET /api/newsletter/inventory',
      'POST /api/newsletter/editorial',
      'GET /api/newsletter/download',
      'POST /api/newsletter/subscribe',
      'GET /api/newsletter/confirm',
      'GET /api/newsletter/unsubscribe',
      'GET /api/newsletter/subscribers/stats',
      'POST /api/newsletter/send-issue',
      'GET /api/integration/files',
      'GET /api/integration/backend-bundle',
    ],
  });
});

// Status check routes (exact parity with original server.py)
const StatusCheckCreateSchema = z.object({
  client_name: z.string().min(1),
});

apiRouter.get('/', (_req: Request, res: Response) => {
  res.json({ message: 'Hello World' });
});

apiRouter.post('/status', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const parsed = StatusCheckCreateSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(422).json({ detail: parsed.error.issues });
      return;
    }
    const statusObj = {
      id: crypto.randomUUID(),
      client_name: parsed.data.client_name,
      timestamp: new Date().toISOString(),
    };
    await db.insertStatusCheck(statusObj);
    res.json(statusObj);
  } catch (err) {
    next(err);
  }
});

apiRouter.get('/status', async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const checks = await db.listStatusChecks(1000);
    res.json(checks);
  } catch (err) {
    next(err);
  }
});

// Feature routers
apiRouter.use('/newsletter', newsletterRouter);
apiRouter.use('/newsletter', subscribersRouter);
apiRouter.use('/integration', integrationRouter);

app.use('/api', apiRouter);

// Error handler
app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
  console.error('[bvm-newsletter-api] Unhandled error:', err.message);
  res.status(500).json({ detail: err.message || 'Internal server error' });
});

const port = Number(process.env.PORT) || 3000;
const server = app.listen(port, '0.0.0.0', () => {
  console.log(`bvm-newsletter-api listening on http://0.0.0.0:${port}`);
});

const shutdown = () => {
  db.close();
  server.close(() => process.exit(0));
};

process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
