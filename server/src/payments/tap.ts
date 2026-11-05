import { createHmac } from 'node:crypto';
import { safeEqual } from '../lib/security.ts';
import { fromMinor, toMinor } from '../lib/money.ts';
import type { ChargeCreated, ChargeRequest, ChargeState, PaymentProvider } from './provider.ts';

const FAILED = new Set(['ABANDONED', 'CANCELLED', 'DECLINED', 'FAILED', 'RESTRICTED', 'TIMEDOUT', 'VOID']);

interface TapCharge {
  id: string;
  status: string;
  amount: number;
  currency: string;
  reference?: { order?: string; gateway?: string; payment?: string };
  transaction?: { url?: string; created?: string };
}

/** Tap Payments (https://developers.tap.company), using its hosted payment page. */
export class TapProvider implements PaymentProvider {
  name = 'tap';
  private secretKey: string;
  private apiBase: string;

  constructor(secretKey: string, apiBase: string) {
    this.secretKey = secretKey;
    this.apiBase = apiBase;
  }

  private async request(path: string, init?: RequestInit): Promise<TapCharge> {
    const response = await fetch(`${this.apiBase}${path}`, {
      ...init,
      headers: {
        authorization: `Bearer ${this.secretKey}`,
        'content-type': 'application/json',
        accept: 'application/json',
      },
      signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok) throw new Error(`Tap returned ${response.status} for ${path}`);
    return (await response.json()) as TapCharge;
  }

  async createCharge(request: ChargeRequest): Promise<ChargeCreated> {
    const charge = await this.request('/charges', {
      method: 'POST',
      body: JSON.stringify({
        amount: fromMinor(request.amountMinor, request.decimals),
        currency: request.currency,
        customer_initiated: true,
        threeDSecure: true,
        save_card: false,
        description: request.description,
        reference: { order: request.paymentId, transaction: request.paymentId },
        customer: { first_name: request.customerName, email: request.customerEmail },
        source: { id: 'src_all' },
        post: { url: request.webhookUrl },
        redirect: { url: request.redirectUrl },
      }),
    });
    const url = charge.transaction?.url;
    if (!url) throw new Error('Tap did not return a payment page');
    return { ref: charge.id, url, status: charge.status };
  }

  async fetchCharge(ref: string, decimals: (currency: string) => number): Promise<ChargeState> {
    const charge = await this.request(`/charges/${encodeURIComponent(ref)}`);
    const status = charge.status === 'CAPTURED' ? 'paid' : FAILED.has(charge.status) ? 'failed' : 'pending';
    return {
      status,
      providerStatus: charge.status,
      amountMinor: toMinor(charge.amount, decimals(charge.currency)),
      currency: charge.currency,
      orderId: charge.reference?.order ?? '',
    };
  }

  /**
   * Checks the `hashstring` header Tap sends with a charge webhook. A valid
   * signature only tells us to look at the charge. Credits are still granted
   * from fetchCharge, so a forged or replayed webhook cannot create money.
   */
  isValidWebhook(signature: string, charge: TapCharge, decimals: number): boolean {
    const text = [
      `x_id${charge.id}`,
      `x_amount${Number(charge.amount).toFixed(decimals)}`,
      `x_currency${charge.currency}`,
      `x_gateway_reference${charge.reference?.gateway ?? ''}`,
      `x_payment_reference${charge.reference?.payment ?? ''}`,
      `x_status${charge.status}`,
      `x_created${charge.transaction?.created ?? ''}`,
    ].join('');
    const expected = createHmac('sha256', this.secretKey).update(text).digest('hex');
    return safeEqual(signature, expected);
  }
}
