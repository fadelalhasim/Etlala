import { now, type Db } from '../db/index.ts';

export type CreditReason = 'signup' | 'purchase' | 'look' | 'admin' | 'refund';

export function creditBalance(db: Db, userId: string): number {
  return db.get<{ balance: number }>(
    'SELECT COALESCE(SUM(delta), 0) AS balance FROM credit_ledger WHERE user_id = ?', userId,
  )!.balance;
}

/** Records a credit movement once. Repeating the same reason and ref does nothing. */
export function addCredits(db: Db, userId: string, delta: number, reason: CreditReason, ref: string): boolean {
  const result = db.run(
    'INSERT OR IGNORE INTO credit_ledger (user_id, delta, reason, ref, created_at) VALUES (?, ?, ?, ?, ?)',
    userId, delta, reason, ref, now(),
  );
  return result.changes === 1;
}
