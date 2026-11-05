import type { Config } from './config.ts';
import { Db } from './db/index.ts';
import { seedReference } from './db/reference.ts';
import { createMailer, type Mailer } from './lib/mailer.ts';
import { MockProvider } from './payments/mock.ts';
import type { PaymentProvider } from './payments/provider.ts';
import { TapProvider } from './payments/tap.ts';

export interface AppContext {
  db: Db;
  config: Config;
  payments: PaymentProvider;
  mailer: Mailer;
}

export function createContext(config: Config): AppContext {
  const db = new Db(config.dbPath);
  seedReference(db);
  const payments = config.payment.provider === 'tap'
    ? new TapProvider(config.payment.tapSecretKey, config.payment.tapApiBase)
    : new MockProvider(db, config);
  return { db, config, payments, mailer: createMailer(config) };
}

/** An expected failure. `code` is translated by the apps, never shown raw. */
export class ApiError extends Error {
  status: number;
  code: string;
  extra?: Record<string, unknown>;

  constructor(status: number, code: string, extra?: Record<string, unknown>) {
    super(code);
    this.status = status;
    this.code = code;
    this.extra = extra;
  }
}
