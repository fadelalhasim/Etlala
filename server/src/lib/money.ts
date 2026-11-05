import type { Db } from '../db/index.ts';

export interface Currency {
  code: string;
  decimals: number;
  usd_rate: number;
  symbol_ar: string;
  symbol_en: string;
  name_ar: string;
  name_en: string;
  active: number;
}

export const toMinor = (amount: number, decimals: number) => Math.round(amount * 10 ** decimals);
export const fromMinor = (minor: number, decimals: number) => minor / 10 ** decimals;

export function currencyMap(db: Db): Map<string, Currency> {
  return new Map(db.all<Currency>('SELECT * FROM currencies').map((currency) => [currency.code, currency]));
}

/** Converts between currencies through their USD rates. */
export function convertMinor(minor: number, from: Currency, to: Currency): number {
  if (from.code === to.code) return minor;
  const usd = fromMinor(minor, from.decimals) * from.usd_rate;
  return toMinor(usd / to.usd_rate, to.decimals);
}
