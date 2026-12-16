import { existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import cookie from '@fastify/cookie';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import multipart from '@fastify/multipart';
import rateLimit from '@fastify/rate-limit';
import fastifyStatic from '@fastify/static';
import Fastify from 'fastify';
import { ApiError, type AppContext } from './context.ts';
import { accountRoutes } from './routes/account.ts';
import { adminRoutes } from './routes/admin.ts';
import { catalogRoutes } from './routes/catalog.ts';
import { paymentRoutes } from './routes/payments.ts';
import { rentalRoutes } from './routes/rentals.ts';
import { sharePage } from './routes/share.ts';

const ADMIN_DIST = join(import.meta.dirname, '..', '..', 'admin', 'dist');
const WEB_DIST = join(import.meta.dirname, '..', '..', 'web', 'dist');

export async function buildApp(ctx: AppContext) {
  const app = Fastify({
    logger: ctx.config.env === 'test' ? false : { level: 'info' },
    bodyLimit: 1024 * 1024,
    trustProxy: ctx.config.env === 'production',
  });

  await app.register(helmet, {
    // Product images are shown by the app, which lives on a different origin.
    crossOriginResourcePolicy: { policy: 'cross-origin' },
    contentSecurityPolicy: {
      useDefaults: false,
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
        fontSrc: ["'self'", 'https://fonts.gstatic.com'],
        // blob: lets the admin panel read a chosen video and preview its pictures on the device.
        imgSrc: ["'self'", 'https:', 'data:', 'blob:'],
        mediaSrc: ["'self'", 'blob:'],
        connectSrc: ["'self'"],
        objectSrc: ["'none'"],
        baseUri: ["'self'"],
        frameAncestors: ["'none'"],
      },
    },
  });
  await app.register(cors, {
    origin: ctx.config.corsOrigins,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
  });
  await app.register(cookie);
  await app.register(multipart);
  await app.register(rateLimit, { global: false });

  app.setErrorHandler((error: Error & { statusCode?: number; validation?: unknown[] }, request, reply) => {
    if (error instanceof ApiError) {
      return reply.code(error.status).send({ error: error.code, ...error.extra });
    }
    if (error.validation) return reply.code(400).send({ error: 'invalid_input', message: error.message });
    if (error.statusCode === 429) return reply.code(429).send({ error: 'rate_limited' });
    if (error.statusCode && error.statusCode < 500) return reply.code(error.statusCode).send({ error: 'bad_request' });
    request.log.error(error);
    return reply.code(500).send({ error: 'server_error' });
  });

  app.get('/health', async () => ({ ok: true }));

  if (!ctx.config.siteOnly) {
    accountRoutes(app, ctx);
    catalogRoutes(app, ctx);
    paymentRoutes(app, ctx);
  }
  rentalRoutes(app, ctx);
  adminRoutes(app, ctx);

  // Pictures of the stock. A new upload gets a new folder, so they can be kept for good.
  mkdirSync(ctx.config.mediaDir, { recursive: true });
  await app.register(fastifyStatic, {
    root: ctx.config.mediaDir, prefix: '/media/', decorateReply: false, index: false, list: false,
    maxAge: '365d', immutable: true,
  });

  // The admin panel is a static build. Unknown /admin paths load the app shell.
  const hasAdminBuild = existsSync(join(ADMIN_DIST, 'index.html'));
  if (hasAdminBuild) {
    await app.register(fastifyStatic, { root: ADMIN_DIST, prefix: '/admin/', wildcard: false });
    app.get('/admin', (_request, reply) => reply.redirect('/admin/', 302));
  }
  // The 3D website lives at the root of the same server.
  if (existsSync(join(WEB_DIST, 'index.html'))) {
    await app.register(fastifyStatic, { root: WEB_DIST, prefix: '/', wildcard: false, index: false, decorateReply: !hasAdminBuild });
    sharePage(app, ctx, WEB_DIST);
  }
  app.setNotFoundHandler((request, reply) => {
    if (hasAdminBuild && request.method === 'GET' && request.url.startsWith('/admin/') && !request.url.startsWith('/admin/api/')) {
      return reply.sendFile('index.html');
    }
    return reply.code(404).send({ error: 'not_found' });
  });

  return app;
}
