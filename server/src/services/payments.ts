import { randomUUID } from 'node:crypto';
import { ApiError, type AppContext } from '../context.ts';
import { now } from '../db/index.ts';
import { currencyMap } from '../lib/money.ts';
import { addCredits } from './credits.ts';

export interface PaymentRow {
  id: string;
  user_id: string | null;
  pack_id: string;
  credits: number;
  amount_minor: number;
  currency: string;
  provider: string;
  provider_ref: string | null;
  provider_status: string | null;
  status: 'pending' | 'paid' | 'failed' | 'mismatch';
  return_to: 'native' | 'web';
  created_at: string;
  paid_at: string | null;
}

interface CheckoutUser {
  id: string;
  email: string;
  name: string | null;
}

export async function startCheckout(
  ctx: AppContext, user: CheckoutUser, packId: string, currency: string, returnTo: 'native' | 'web',
) {
  const { db, config, payments } = ctx;
  // The price always comes from our database, never from the request.
  const pack = db.get<{ credits: number; amount_minor: number; name_en: string }>(
    `SELECT p.credits, p.name_en, pp.amount_minor
     FROM credit_packs p JOIN pack_prices pp ON pp.pack_id = p.id
     WHERE p.id = ? AND p.active = 1 AND pp.currency = ?`,
    packId, currency,
  );
  if (!pack) throw new ApiError(404, 'pack_not_found');
  const decimals = currencyMap(db).get(currency)!.decimals;

  const id = randomUUID();
  db.run(
    `INSERT INTO payments (id, user_id, pack_id, credits, amount_minor, currency, provider, return_to, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    id, user.id, packId, pack.credits, pack.amount_minor, currency, payments.name, returnTo, now(),
  );

  try {
    const charge = await payments.createCharge({
      paymentId: id,
      amountMinor: pack.amount_minor,
      currency,
      decimals,
      description: `${config.brandEn}: ${pack.name_en}`,
      customerName: user.name?.trim() || 'Customer',
      customerEmail: user.email,
      redirectUrl: `${config.publicUrl}/payments/return/${id}`,
      webhookUrl: `${config.publicUrl}/webhooks/${payments.name}`,
    });
    db.run('UPDATE payments SET provider_ref = ?, provider_status = ? WHERE id = ?', charge.ref, charge.status, id);
    return { paymentId: id, url: charge.url };
  } catch (error) {
    db.run(`UPDATE payments SET status = 'failed', provider_status = 'CREATE_FAILED' WHERE id = ?`, id);
    console.error('Could not create the charge', error);
    throw new ApiError(502, 'payment_unavailable');
  }
}

/**
 * Brings a payment up to date by asking the provider directly, then grants
 * credits once. Webhooks, return pages and app polling all end up here, so the
 * order they arrive in, or arriving twice, cannot change the outcome.
 */
export async function syncPayment(ctx: AppContext, paymentId: string): Promise<PaymentRow | undefined> {
  const { db, payments } = ctx;
  const payment = db.get<PaymentRow>('SELECT * FROM payments WHERE id = ?', paymentId);
  if (!payment || payment.status === 'paid' || !payment.provider_ref) return payment;

  const currencies = currencyMap(db);
  const charge = await payments.fetchCharge(payment.provider_ref, (code) => currencies.get(code)?.decimals ?? 2);

  const matches = charge.orderId === payment.id
    && charge.amountMinor === payment.amount_minor
    && charge.currency === payment.currency;

  db.tx(() => {
    if (!matches) {
      db.run(`UPDATE payments SET status = 'mismatch', provider_status = ? WHERE id = ?`, charge.providerStatus, payment.id);
    } else if (charge.status === 'paid') {
      db.run(
        `UPDATE payments SET status = 'paid', provider_status = ?, paid_at = ? WHERE id = ?`,
        charge.providerStatus, now(), payment.id,
      );
      if (payment.user_id) addCredits(db, payment.user_id, payment.credits, 'purchase', payment.id);
    } else {
      db.run(
        'UPDATE payments SET status = ?, provider_status = ? WHERE id = ?',
        charge.status, charge.providerStatus, payment.id,
      );
    }
  });
  return db.get<PaymentRow>('SELECT * FROM payments WHERE id = ?', paymentId);
}
