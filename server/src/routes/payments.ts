import type { FastifyInstance, FastifyReply } from 'fastify';
import { ApiError, type AppContext } from '../context.ts';
import { currencyMap, fromMinor } from '../lib/money.ts';
import { escapeHtml, safeEqual } from '../lib/security.ts';
import { TapProvider } from '../payments/tap.ts';
import { creditBalance } from '../services/credits.ts';
import { startCheckout, syncPayment, type PaymentRow } from '../services/payments.ts';
import { handleStoreEvent, syncStorePurchases, type StoreEvent } from '../services/storePurchases.ts';
import { userGuard } from './account.ts';

function page(reply: FastifyReply, webAppUrl: string, title: string, body: string) {
  reply
    .type('text/html; charset=utf-8')
    // These pages have their own policy: they hand control back to the app.
    .header('content-security-policy', `default-src 'none'; style-src 'unsafe-inline'; form-action 'self' ${webAppUrl}`)
    .send(`<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><title>${escapeHtml(title)}</title>
<style>
  body{margin:0;min-height:100vh;display:grid;place-items:center;background:#FAF6F0;color:#1E1A17;font:16px/1.6 system-ui,sans-serif;padding:24px;box-sizing:border-box}
  main{max-width:380px;width:100%;background:#fff;border:1px solid #E6DED2;border-radius:12px;padding:32px;text-align:center}
  h1{font-size:22px;margin:0 0 8px}
  p{margin:0 0 20px;color:#5F564E}
  .amount{font-size:28px;font-weight:700;margin:8px 0 24px;color:#1E1A17}
  .note{font-size:13px;background:#F6EBD9;color:#6B4E16;padding:8px 12px;border-radius:8px;margin-bottom:20px}
  a.button,button{display:block;width:100%;box-sizing:border-box;padding:14px;border-radius:10px;border:1px solid #1E1A17;background:#1E1A17;color:#fff;font:inherit;font-weight:600;text-decoration:none;cursor:pointer;margin-top:10px}
  button.secondary{background:transparent;color:#1E1A17}
</style></head><body><main>${body}</main></body></html>`);
}

export function paymentRoutes(app: FastifyInstance, ctx: AppContext) {
  const { db, config, payments } = ctx;
  const guard = userGuard(ctx);

  app.get<{ Querystring: { currency?: string } }>('/v1/packs', async (request) => {
    const currency = request.query.currency ?? 'SAR';
    const rows = db.all<{ id: string; name_ar: string; name_en: string; credits: number; amount_minor: number; store_product_id: string | null }>(
      `SELECT p.id, p.name_ar, p.name_en, p.credits, p.store_product_id, pp.amount_minor
       FROM credit_packs p JOIN pack_prices pp ON pp.pack_id = p.id
       WHERE p.active = 1 AND pp.currency = ? ORDER BY p.sort`,
      currency,
    );
    return {
      currency,
      packs: rows.map((row) => ({
        id: row.id,
        name: { ar: row.name_ar, en: row.name_en },
        credits: row.credits,
        amountMinor: row.amount_minor,
        storeProductId: row.store_product_id,
      })),
    };
  });

  app.post<{ Body: { packId: string; currency: string; returnTo?: 'native' | 'web' } }>(
    '/v1/payments/checkout',
    {
      preHandler: guard,
      config: { rateLimit: { max: 20, timeWindow: '1 minute' } },
      schema: {
        body: {
          type: 'object',
          required: ['packId', 'currency'],
          additionalProperties: false,
          properties: {
            packId: { type: 'string', maxLength: 40 },
            currency: { type: 'string', pattern: '^[A-Z]{3}$' },
            returnTo: { enum: ['native', 'web'] },
          },
        },
      },
    },
    async (request, reply) => {
      const user = db.get<{ id: string; email: string; name: string | null }>(
        'SELECT id, email, name FROM users WHERE id = ?', request.userId,
      )!;
      const { packId, currency, returnTo } = request.body;
      // Store rules: inside the mobile apps these fees must go through store billing.
      if (config.revenueCat.secretKey && returnTo !== 'web') throw new ApiError(403, 'store_billing_required');
      reply.code(201);
      return startCheckout(ctx, user, packId, currency, returnTo ?? 'native');
    },
  );

  app.get<{ Params: { id: string } }>('/v1/payments/:id', { preHandler: guard }, async (request) => {
    const owned = db.get<{ id: string }>('SELECT id FROM payments WHERE id = ? AND user_id = ?', request.params.id, request.userId);
    if (!owned) throw new ApiError(404, 'payment_not_found');
    const payment = (await syncPayment(ctx, owned.id))!;
    return { id: payment.id, status: payment.status, credits: creditBalance(db, request.userId) };
  });

  /** The hosted payment page sends the customer's browser here when it finishes. */
  app.get<{ Params: { id: string } }>('/payments/return/:id', async (request, reply) => {
    const payment = await syncPayment(ctx, request.params.id).catch((error) => {
      request.log.error({ error }, 'Could not verify the payment on return');
      return db.get<PaymentRow>('SELECT * FROM payments WHERE id = ?', request.params.id);
    });
    if (!payment) throw new ApiError(404, 'payment_not_found');

    if (payment.return_to === 'web') {
      return reply.redirect(`${config.webAppUrl}/payment-result?id=${payment.id}`, 302);
    }
    const deepLink = `${config.appScheme}://payment-result?id=${payment.id}`;
    return page(reply, config.webAppUrl, config.brandAr, `
      <h1>${payment.status === 'paid' ? 'تمت عملية الدفع' : 'لم تكتمل عملية الدفع'}</h1>
      <p>${payment.status === 'paid' ? 'Payment complete' : 'Payment not completed'}</p>
      <a class="button" href="${escapeHtml(deepLink)}">العودة إلى التطبيق / Back to the app</a>`);
  });

  /** The app calls this after a store purchase, and on opening the screen in case one was interrupted. */
  app.post(
    '/v1/payments/store/sync',
    { preHandler: guard, config: { rateLimit: { max: 30, timeWindow: '1 minute' } } },
    async (request) => {
      const granted = await syncStorePurchases(ctx, request.userId);
      return { granted, credits: creditBalance(db, request.userId) };
    },
  );

  app.post<{ Body: { event?: StoreEvent } }>('/webhooks/revenuecat', async (request, reply) => {
    const { secretKey, webhookAuth } = config.revenueCat;
    if (!secretKey) throw new ApiError(404, 'not_found');
    if (!safeEqual(String(request.headers.authorization ?? ''), webhookAuth)) {
      request.log.warn('Rejected a RevenueCat webhook with a wrong authorization header');
      return reply.code(401).send({ error: 'unauthorized' });
    }
    if (request.body?.event) await handleStoreEvent(ctx, request.body.event);
    return { ok: true };
  });

  app.post<{ Params: { provider: string }; Body: Record<string, unknown> }>('/webhooks/:provider', async (request, reply) => {
    if (request.params.provider !== payments.name || !(payments instanceof TapProvider)) {
      throw new ApiError(404, 'not_found');
    }
    const charge = request.body as unknown as Parameters<TapProvider['isValidWebhook']>[1];
    const signature = String(request.headers.hashstring ?? '');
    const decimals = currencyMap(db).get(charge?.currency)?.decimals ?? 2;
    if (!charge?.id || !payments.isValidWebhook(signature, charge, decimals)) {
      request.log.warn('Rejected a webhook with an invalid signature');
      return reply.code(401).send({ error: 'invalid_signature' });
    }
    const payment = db.get<{ id: string }>('SELECT id FROM payments WHERE provider_ref = ?', charge.id);
    if (payment) await syncPayment(ctx, payment.id);
    return { ok: true };
  });

  if (config.payment.provider !== 'mock') return;

  // Development stand-in for the gateway's hosted page. Not registered with a real provider.
  // Its buttons are plain HTML forms and carry no data, so the body is ignored.
  app.addContentTypeParser('application/x-www-form-urlencoded', (_request, _payload, done) => done(null, {}));

  const pending = (id: string) => {
    const payment = db.get<PaymentRow>('SELECT * FROM payments WHERE id = ?', id);
    if (!payment) throw new ApiError(404, 'payment_not_found');
    return payment;
  };

  app.get<{ Params: { id: string } }>('/mock-pay/:id', async (request, reply) => {
    const payment = pending(request.params.id);
    const currency = currencyMap(db).get(payment.currency)!;
    const amount = fromMinor(payment.amount_minor, currency.decimals).toFixed(currency.decimals);
    return page(reply, config.webAppUrl, 'Test payment', `
      <div class="note">صفحة دفع تجريبية، ولن يُخصم أي مبلغ. Test page, no money moves.</div>
      <h1>تأكيد الدفع</h1>
      <div class="amount">${escapeHtml(amount)} ${escapeHtml(currency.symbol_ar)}</div>
      <form method="post" action="/mock-pay/${escapeHtml(payment.id)}/CAPTURED"><button>ادفع / Pay</button></form>
      <form method="post" action="/mock-pay/${escapeHtml(payment.id)}/CANCELLED"><button class="secondary">إلغاء / Cancel</button></form>`);
  });

  app.post<{ Params: { id: string; outcome: string } }>('/mock-pay/:id/:outcome', async (request, reply) => {
    const payment = pending(request.params.id);
    if (!['CAPTURED', 'CANCELLED'].includes(request.params.outcome)) throw new ApiError(400, 'invalid_outcome');
    db.run('UPDATE payments SET provider_status = ? WHERE id = ?', request.params.outcome, payment.id);
    return reply.redirect(`/payments/return/${payment.id}`, 303);
  });
}
