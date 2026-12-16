import { randomBytes } from 'node:crypto';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

export interface Config {
  env: 'development' | 'production' | 'test';
  /** Runs the 3D website and its admin pages alone, without the mobile app's accounts and payments. */
  siteOnly: boolean;
  port: number;
  host: string;
  dbPath: string;
  /** Pictures of the shop's stock. Back it up with the database. */
  mediaDir: string;
  /** Public base URL of this server, used for payment redirects and image links. */
  publicUrl: string;
  /** Where the web build of the app lives. Payment returns may only go here. */
  webAppUrl: string;
  appScheme: string;
  corsOrigins: string[];
  jwtSecret: string;
  brandAr: string;
  brandEn: string;
  payment: {
    provider: 'mock' | 'tap';
    tapSecretKey: string;
    tapApiBase: string;
  };
  /** Verifies App Store and Google Play purchases. Empty in plain development. */
  revenueCat: {
    secretKey: string;
    webhookAuth: string;
    apiBase: string;
  };
  mail: {
    provider: 'console' | 'resend';
    resendApiKey: string;
    from: string;
  };
  /** Where the shop is told about each new fitting request. Empty means only the admin panel shows it. */
  bookingEmail: string;
  /** Requests per minute allowed on the sign-in endpoints, per IP. */
  authRateLimit: number;
}

/**
 * Reads settings from the environment. Anything unsafe in production stops the
 * server at boot, so a misconfigured deployment cannot start taking traffic.
 */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const mode = (env.NODE_ENV ?? 'development') as Config['env'];
  const production = mode === 'production';
  const siteOnly = env.SITE_ONLY === '1';
  const port = Number(env.PORT ?? 4000);
  const dbPath = env.DB_PATH ?? 'data/app.db';

  const config: Config = {
    env: mode,
    siteOnly,
    port,
    host: env.HOST ?? '0.0.0.0',
    dbPath,
    mediaDir: env.MEDIA_DIR ?? (dbPath === ':memory:' ? join(tmpdir(), `etlala-media-${randomBytes(6).toString('hex')}`) : join(dirname(dbPath), 'media')),
    publicUrl: (env.PUBLIC_URL ?? `http://localhost:${port}`).replace(/\/$/, ''),
    webAppUrl: (env.WEB_APP_URL ?? 'http://localhost:8081').replace(/\/$/, ''),
    appScheme: env.APP_SCHEME ?? 'looks',
    corsOrigins: (env.CORS_ORIGINS ?? 'http://localhost:8081').split(',').map((origin) => origin.trim()).filter(Boolean),
    jwtSecret: env.JWT_SECRET ?? (production ? '' : randomBytes(32).toString('hex')),
    brandAr: env.BRAND_NAME_AR ?? 'إطلالة',
    brandEn: env.BRAND_NAME_EN ?? 'Etlala',
    payment: {
      provider: (siteOnly ? 'mock' : env.PAYMENT_PROVIDER ?? (production ? 'tap' : 'mock')) as 'mock' | 'tap',
      tapSecretKey: env.TAP_SECRET_KEY ?? '',
      tapApiBase: (env.TAP_API_BASE ?? 'https://api.tap.company/v2').replace(/\/$/, ''),
    },
    revenueCat: {
      secretKey: env.REVENUECAT_SECRET_KEY ?? '',
      webhookAuth: env.REVENUECAT_WEBHOOK_AUTH ?? '',
      apiBase: (env.REVENUECAT_API_BASE ?? 'https://api.revenuecat.com/v1').replace(/\/$/, ''),
    },
    mail: {
      provider: env.RESEND_API_KEY ? 'resend' : 'console',
      resendApiKey: env.RESEND_API_KEY ?? '',
      from: env.MAIL_FROM ?? '',
    },
    bookingEmail: env.BOOKING_EMAIL?.trim() ?? '',
    authRateLimit: Number(env.AUTH_RATE_LIMIT ?? 20),
  };

  const problems: string[] = [];
  if (config.payment.provider === 'tap' && !config.payment.tapSecretKey) {
    problems.push('TAP_SECRET_KEY is required when PAYMENT_PROVIDER=tap');
  }
  if (config.revenueCat.secretKey && config.revenueCat.webhookAuth.length < 24) {
    problems.push('REVENUECAT_WEBHOOK_AUTH must be at least 24 characters');
  }
  if (production) {
    if (!siteOnly && !config.revenueCat.secretKey) problems.push('REVENUECAT_SECRET_KEY is required: the mobile apps sell through the stores');
    if (config.jwtSecret.length < 32) problems.push('JWT_SECRET must be at least 32 characters');
    if (!siteOnly && config.payment.provider === 'mock') problems.push('The mock payment provider cannot run in production');
    if (config.payment.tapSecretKey.startsWith('sk_test_')) problems.push('TAP_SECRET_KEY is a test key');
    if (!config.publicUrl.startsWith('https://')) problems.push('PUBLIC_URL must use https in production');
    if (config.mail.provider === 'console') {
      if (!siteOnly) problems.push('RESEND_API_KEY is required so password resets can be sent');
      else if (config.bookingEmail) problems.push('RESEND_API_KEY is required to send fitting requests to BOOKING_EMAIL');
    }
    if (config.mail.provider === 'resend' && !config.mail.from) problems.push('MAIL_FROM is required');
  }
  if (problems.length > 0) throw new Error(`Invalid configuration:\n- ${problems.join('\n- ')}`);
  return config;
}
