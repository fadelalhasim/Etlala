import type { Config } from '../config.ts';
import type { Db } from '../db/index.ts';
import type { ChargeCreated, ChargeRequest, ChargeState, PaymentProvider } from './provider.ts';

/**
 * Stands in for the payment gateway during development. It behaves like a real
 * hosted page (see /mock-pay) and config.ts refuses to start it in production.
 */
export class MockProvider implements PaymentProvider {
  name = 'mock';
  private db: Db;
  private publicUrl: string;

  constructor(db: Db, config: Config) {
    this.db = db;
    this.publicUrl = config.publicUrl;
  }

  async createCharge(request: ChargeRequest): Promise<ChargeCreated> {
    const ref = `mock_${request.paymentId}`;
    return { ref, url: `${this.publicUrl}/mock-pay/${request.paymentId}`, status: 'INITIATED' };
  }

  async fetchCharge(ref: string): Promise<ChargeState> {
    const payment = this.db.get<{ id: string; amount_minor: number; currency: string; provider_status: string | null }>(
      'SELECT id, amount_minor, currency, provider_status FROM payments WHERE provider_ref = ?', ref,
    );
    if (!payment) throw new Error('Unknown mock charge');
    const providerStatus = payment.provider_status ?? 'INITIATED';
    return {
      status: providerStatus === 'CAPTURED' ? 'paid' : providerStatus === 'CANCELLED' ? 'failed' : 'pending',
      providerStatus,
      amountMinor: payment.amount_minor,
      currency: payment.currency,
      orderId: payment.id,
    };
  }
}
