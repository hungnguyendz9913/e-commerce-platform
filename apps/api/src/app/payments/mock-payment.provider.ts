import {
  BadRequestException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import type { Payment, TransactionClient } from '@e-commerce-platform/database';
import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import {
  PAYMENT_OUTCOMES,
  type PaymentOutcome,
  type PaymentProvider,
  type ProviderPaymentEvent,
} from './payment-provider';

const WEBHOOK_WINDOW_MS = 5 * 60_000;
const DEFAULT_TTL_SECONDS = 15 * 60;

@Injectable()
export class MockPaymentProvider implements PaymentProvider {
  readonly enabled = process.env.PAYMENT_MOCK_ENABLED === 'true';
  private readonly secret = process.env.PAYMENT_MOCK_SIGNING_SECRET ?? '';
  private readonly ttlSeconds = Number(
    process.env.PAYMENT_MOCK_TTL_SECONDS || DEFAULT_TTL_SECONDS,
  );

  constructor() {
    if (!this.enabled) return;
    if (!/^[a-f0-9]{64}$/i.test(this.secret)) {
      throw new Error(
        'PAYMENT_MOCK_SIGNING_SECRET must contain 64 hexadecimal characters',
      );
    }
    if (
      !Number.isInteger(this.ttlSeconds) ||
      this.ttlSeconds < 5 ||
      this.ttlSeconds > 3600
    ) {
      throw new Error(
        'PAYMENT_MOCK_TTL_SECONDS must be an integer from 5 to 3600',
      );
    }
  }

  assertEnabled() {
    if (!this.enabled)
      throw new NotFoundException('Mock payments are disabled');
  }

  deadline(now = Date.now()) {
    return new Date(now + this.ttlSeconds * 1000);
  }

  createReference() {
    return `mock_${randomUUID()}`;
  }

  async createSession(payment: Payment, tx: TransactionClient) {
    await tx.mockPaymentSession.create({ data: { paymentId: payment.id } });
  }

  redirectUrl(payment: Payment) {
    return `/payment/mock/${payment.id}`;
  }

  async recordOutcome(
    payment: Payment,
    outcome: PaymentOutcome,
    now: Date,
    tx: TransactionClient,
  ) {
    await tx.mockPaymentSession.updateMany({
      where: { paymentId: payment.id, outcome: null },
      data: { outcome, decidedAt: now },
    });
    return this.queryStatus(payment, tx);
  }

  async queryStatus(
    payment: Payment,
    tx: TransactionClient,
  ): Promise<ProviderPaymentEvent | null> {
    const session = await tx.mockPaymentSession.findUnique({
      where: { paymentId: payment.id },
    });
    if (!session?.outcome || !session.decidedAt || !payment.externalPaymentId)
      return null;
    return {
      id: `mock_event_${payment.id}`,
      reference: payment.externalPaymentId,
      amount: payment.amount.toFixed(2),
      currency: payment.currency,
      outcome: session.outcome as PaymentOutcome,
      occurredAt: session.decidedAt.toISOString(),
    };
  }

  async expireSession(payment: Payment, tx: TransactionClient) {
    await this.recordOutcome(payment, 'EXPIRED', new Date(), tx);
  }

  signedEvent(event: ProviderPaymentEvent, now = Date.now()) {
    const body = Buffer.from(JSON.stringify(event));
    const timestamp = String(Math.floor(now / 1000));
    return { body, timestamp, signature: this.sign(body, timestamp) };
  }

  verifyEvent(
    body: Buffer,
    signature: string,
    timestamp: string,
  ): ProviderPaymentEvent {
    this.assertEnabled();
    if (
      !Buffer.isBuffer(body) ||
      body.length > 4096 ||
      !/^\d{10}$/.test(timestamp) ||
      Math.abs(Date.now() - Number(timestamp) * 1000) > WEBHOOK_WINDOW_MS ||
      !/^[a-f0-9]{64}$/i.test(signature) ||
      !timingSafeEqual(
        Buffer.from(signature, 'hex'),
        Buffer.from(this.sign(body, timestamp), 'hex'),
      )
    ) {
      throw new UnauthorizedException('Invalid payment webhook signature');
    }

    return this.normalizeEvent(body);
  }

  private sign(body: Buffer, timestamp: string) {
    return createHmac('sha256', Buffer.from(this.secret, 'hex'))
      .update(timestamp)
      .update('.')
      .update(body)
      .digest('hex');
  }

  private normalizeEvent(body: Buffer): ProviderPaymentEvent {
    let value: ProviderPaymentEvent;
    try {
      value = JSON.parse(body.toString('utf8'));
    } catch {
      throw new BadRequestException('Malformed payment event');
    }
    if (
      !value ||
      typeof value !== 'object' ||
      Object.keys(value).length !== 6 ||
      typeof value.id !== 'string' ||
      !/^mock_event_[A-Za-z0-9_-]{1,80}$/.test(value.id) ||
      typeof value.reference !== 'string' ||
      !/^mock_[A-Za-z0-9_-]{1,80}$/.test(value.reference) ||
      typeof value.amount !== 'string' ||
      !/^\d{1,10}\.\d{2}$/.test(value.amount) ||
      typeof value.currency !== 'string' ||
      !/^[A-Z]{3}$/.test(value.currency) ||
      !PAYMENT_OUTCOMES.includes(value.outcome) ||
      typeof value.occurredAt !== 'string' ||
      !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value.occurredAt) ||
      Number.isNaN(Date.parse(value.occurredAt)) ||
      new Date(value.occurredAt).toISOString() !== value.occurredAt ||
      Date.parse(value.occurredAt) > Date.now() + WEBHOOK_WINDOW_MS
    ) {
      throw new BadRequestException('Malformed payment event');
    }
    return value;
  }
}
