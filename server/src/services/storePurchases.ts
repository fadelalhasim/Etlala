import { randomUUID } from 'node:crypto';
import { ApiError, type AppContext } from '../context.ts';
import { now } from '../db/index.ts';
import { currencyMap, toMinor } from '../lib/money.ts';
import { addCredits } from './credits.ts';

interface StoreTransaction {
  id: string;
  is_sandbox?: boolean;
  purchase_date?: string;
  store?: string;
  store_transaction_id?: string;
}

interface Subscriber {
  subscriber?: { non_subscriptions?: Record<string, StoreTransaction[]> };
}

export interface StoreEvent {
  type?: string;
  app_user_id?: string;
  product_id?: string;
  transaction_id?: string;
  original_transaction_id?: string;
  price?: number;
  price_in_purchased_currency?: number;
  currency?: string;
  cancel_reason?: string;
}

async function revenueCat(ctx: AppContext, path: string, method = 'GET') {
  const { apiBase, secretKey } = ctx.config.revenueCat;
  const response = await fetch(`${apiBase}${path}`, {
    method,
    headers: { authorization: `Bearer ${secretKey}`, accept: 'application/json' },
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) throw new Error(`RevenueCat returned ${response.status} for ${method} ${path}`);
  return response.json();
}

/**
 * Grants credits for store purchases RevenueCat has verified with Apple or
 * Google. The app only ever says "please check". What it claims about a purchase
 * is never used, and each transaction can be credited once, to one account.
 */
export async function syncStorePurchases(ctx: AppContext, userId: string): Promise<number> {
  const { db } = ctx;
  if (!ctx.config.revenueCat.secretKey) throw new ApiError(404, 'not_found');

  let data: Subscriber;
  try {
    data = (await revenueCat(ctx, `/subscribers/${encodeURIComponent(userId)}`)) as Subscriber;
  } catch (error) {
    console.error('Could not read store purchases', error);
    throw new ApiError(502, 'payment_unavailable');
  }

  let granted = 0;
  for (const [productId, transactions] of Object.entries(data.subscriber?.non_subscriptions ?? {})) {
    const pack = db.get<{ id: string; credits: number }>('SELECT id, credits FROM credit_packs WHERE store_product_id = ?', productId);
    if (!pack) {
      console.error(`A store purchase has no matching pack: ${productId}`);
      continue;
    }
    for (const transaction of transactions) {
      const ref = `rc_${transaction.id}`;
      db.tx(() => {
        const inserted = db.run(
          `INSERT OR IGNORE INTO payments (id, user_id, pack_id, credits, amount_minor, currency, provider, provider_ref,
             provider_status, status, created_at, paid_at, is_sandbox, store_ref)
           VALUES (?, ?, ?, ?, 0, 'USD', 'revenuecat', ?, ?, 'paid', ?, ?, ?, ?)`,
          randomUUID(), userId, pack.id, pack.credits, ref, transaction.store ?? null, now(),
          transaction.purchase_date ?? now(), transaction.is_sandbox ? 1 : 0, transaction.store_transaction_id ?? null,
        );
        if (inserted.changes === 1 && addCredits(db, userId, pack.credits, 'purchase', ref)) granted += pack.credits;
      });
    }
  }
  return granted;
}

/** Finds the payment an event is about, by store id, or the newest one not yet priced. */
function paymentForEvent(ctx: AppContext, userId: string, event: StoreEvent) {
  const { db } = ctx;
  const ids = [event.transaction_id, event.original_transaction_id].filter((id): id is string => !!id);
  for (const id of ids) {
    const found = db.get<{ id: string; provider_ref: string; credits: number; status: string }>(
      `SELECT id, provider_ref, credits, status FROM payments WHERE provider = 'revenuecat' AND user_id = ? AND store_ref = ?`, userId, id,
    );
    if (found) return found;
  }
  if (event.type !== 'NON_RENEWING_PURCHASE') return undefined;
  return db.get<{ id: string; provider_ref: string; credits: number; status: string }>(
    `SELECT p.id, p.provider_ref, p.credits, p.status FROM payments p JOIN credit_packs c ON c.id = p.pack_id
     WHERE p.provider = 'revenuecat' AND p.user_id = ? AND c.store_product_id = ? AND p.amount_minor = 0
     ORDER BY p.created_at DESC LIMIT 1`,
    userId, event.product_id ?? '',
  );
}

/**
 * Handles a RevenueCat event. Delivery can repeat or arrive late, so everything
 * here is safe to run twice. Purchases are re-read from RevenueCat rather than
 * taken from the event.
 */
export async function handleStoreEvent(ctx: AppContext, event: StoreEvent) {
  const { db } = ctx;
  const userId = event.app_user_id;
  if (!userId || !db.get('SELECT id FROM users WHERE id = ?', userId)) return;

  if (event.type === 'NON_RENEWING_PURCHASE') {
    await syncStorePurchases(ctx, userId);
    const payment = paymentForEvent(ctx, userId, event);
    if (!payment) return;
    const currency = event.currency ? currencyMap(db).get(event.currency) : undefined;
    const amount = currency ? event.price_in_purchased_currency : event.price;
    if (typeof amount === 'number' && amount > 0) {
      db.run(
        'UPDATE payments SET amount_minor = ?, currency = ?, store_ref = COALESCE(store_ref, ?) WHERE id = ?',
        toMinor(amount, currency?.decimals ?? 2), currency?.code ?? 'USD', event.transaction_id ?? null, payment.id,
      );
    }
    return;
  }

  // Only a refund takes credits back. Other cancellations do not apply to one-time purchases.
  if (event.type === 'CANCELLATION' && event.cancel_reason === 'CUSTOMER_SUPPORT') {
    const payment = paymentForEvent(ctx, userId, event);
    if (!payment) {
      console.error(`A refund could not be matched to a payment: ${event.transaction_id}`);
      return;
    }
    db.tx(() => {
      db.run(`UPDATE payments SET status = 'refunded', provider_status = 'REFUNDED' WHERE id = ?`, payment.id);
      addCredits(db, userId, -payment.credits, 'refund', payment.provider_ref);
    });
  }
}

/** Removes the customer from RevenueCat too. Failure must not block account deletion. */
export async function deleteStoreCustomer(ctx: AppContext, userId: string) {
  if (!ctx.config.revenueCat.secretKey) return;
  await revenueCat(ctx, `/subscribers/${encodeURIComponent(userId)}`, 'DELETE').catch((error) => {
    console.error('Could not delete the customer from RevenueCat', error);
  });
}
