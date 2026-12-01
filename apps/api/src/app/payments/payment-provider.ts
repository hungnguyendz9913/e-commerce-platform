import type { Payment, TransactionClient } from '@e-commerce-platform/database';

export const PAYMENT_OUTCOMES = [
  'SUCCEEDED',
  'FAILED',
  'CANCELED',
  'EXPIRED',
] as const;
export type PaymentOutcome = (typeof PAYMENT_OUTCOMES)[number];

export interface ProviderPaymentEvent {
  id: string;
  reference: string;
  amount: string;
  currency: string;
  outcome: PaymentOutcome;
  occurredAt: string;
}

export interface PaymentProvider {
  createReference(): string;
  createSession(payment: Payment, tx: TransactionClient): Promise<void>;
  redirectUrl(payment: Payment): string;
  verifyEvent(
    body: Buffer,
    signature: string,
    timestamp: string,
  ): ProviderPaymentEvent;
  queryStatus(
    payment: Payment,
    tx: TransactionClient,
  ): Promise<ProviderPaymentEvent | null>;
  expireSession(payment: Payment, tx: TransactionClient): Promise<void>;
}
