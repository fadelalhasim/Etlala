export interface ChargeRequest {
  paymentId: string;
  amountMinor: number;
  currency: string;
  decimals: number;
  description: string;
  customerName: string;
  customerEmail: string;
  redirectUrl: string;
  webhookUrl: string;
}

export interface ChargeCreated {
  ref: string;
  /** Hosted payment page. Card details are entered there, never in our app. */
  url: string;
  status: string;
}

export interface ChargeState {
  status: 'paid' | 'failed' | 'pending';
  providerStatus: string;
  amountMinor: number;
  currency: string;
  /** The payment id we sent when creating the charge. */
  orderId: string;
}

export interface PaymentProvider {
  name: string;
  createCharge(request: ChargeRequest): Promise<ChargeCreated>;
  /** Asks the provider directly. This is the only source of truth for money. */
  fetchCharge(ref: string, decimals: (currency: string) => number): Promise<ChargeState>;
}
