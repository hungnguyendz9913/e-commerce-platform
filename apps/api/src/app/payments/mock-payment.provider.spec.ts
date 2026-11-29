import {
  BadRequestException,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import type { Payment, TransactionClient } from '@e-commerce-platform/database';
import { MockPaymentProvider } from './mock-payment.provider';
import { isActivePayment, isRetryablePayment } from './payment-state';
import type { ProviderPaymentEvent } from './payment-provider';

const currentTime = new Date('2026-11-29T16:00:00.000Z');
const event: ProviderPaymentEvent = {
  id: 'mock_event_attempt',
  reference: 'mock_reference',
  amount: '50000.00',
  currency: 'VND',
  outcome: 'SUCCEEDED',
  occurredAt: currentTime.toISOString(),
};

describe('mock payment provider', () => {
  beforeEach(() => {
    jest.replaceProperty(process, 'env', {
      ...process.env,
      PAYMENT_MOCK_ENABLED: 'true',
      PAYMENT_MOCK_SIGNING_SECRET: '1b'.repeat(32),
      PAYMENT_MOCK_TTL_SECONDS: '15',
    });
    jest.useFakeTimers().setSystemTime(currentTime);
  });

  afterEach(() => {
    jest.restoreAllMocks();
    jest.useRealTimers();
  });

  it('requires explicit opt-in and rejects weak or invalid configuration', () => {
    process.env.PAYMENT_MOCK_SIGNING_SECRET = '';
    expect(() => new MockPaymentProvider()).toThrow(
      'PAYMENT_MOCK_SIGNING_SECRET',
    );
    process.env.PAYMENT_MOCK_SIGNING_SECRET = '1b'.repeat(32);
    process.env.PAYMENT_MOCK_TTL_SECONDS = '1';
    expect(() => new MockPaymentProvider()).toThrow('PAYMENT_MOCK_TTL_SECONDS');
    process.env.PAYMENT_MOCK_ENABLED = 'false';
    expect(() => new MockPaymentProvider().assertEnabled()).toThrow(
      NotFoundException,
    );
  });

  it('specifies a deadline and signs the original event body', () => {
    const provider = new MockPaymentProvider();
    expect(provider.deadline().getTime()).toBe(currentTime.getTime() + 15_000);
    const { body, signature, timestamp } = provider.signedEvent(event);
    expect(provider.verifyEvent(body, signature, timestamp)).toEqual(event);
    expect(() =>
      provider.verifyEvent(
        Buffer.concat([body, Buffer.from(' ')]),
        signature,
        timestamp,
      ),
    ).toThrow(UnauthorizedException);
    expect(() => provider.verifyEvent(body, 'invalid', timestamp)).toThrow(
      UnauthorizedException,
    );
  });

  it.each([-301_000, 301_000])(
    'rejects a signature timestamp shifted %s ms',
    (delta) => {
      const provider = new MockPaymentProvider();
      const { body, signature, timestamp } = provider.signedEvent(
        event,
        currentTime.getTime() + delta,
      );
      expect(() => provider.verifyEvent(body, signature, timestamp)).toThrow(
        UnauthorizedException,
      );
    },
  );

  it.each([
    { amount: '50000' },
    { outcome: 'PAY' },
    { occurredAt: '2026-11-31T16:00:00.000Z' },
  ])('rejects invalid signed event fields %j', (changes) => {
    const provider = new MockPaymentProvider();
    const { body, signature, timestamp } = provider.signedEvent({
      ...event,
      ...changes,
    } as ProviderPaymentEvent);
    expect(() => provider.verifyEvent(body, signature, timestamp)).toThrow(
      BadRequestException,
    );
  });

  it('creates a session and queries its persisted outcome, then expires an undecided session', async () => {
    const provider = new MockPaymentProvider();
    const reference = provider.createReference();
    const payment = {
      id: 'attempt',
      externalPaymentId: reference,
      amount: 50000,
      currency: 'VND',
    } as unknown as Payment;
    const mockPaymentSession = {
      create: jest.fn(),
      findUnique: jest
        .fn()
        .mockResolvedValueOnce({ outcome: null })
        .mockResolvedValue({
          outcome: 'EXPIRED',
          decidedAt: currentTime,
        }),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    };
    const tx = { mockPaymentSession } as unknown as TransactionClient;
    await provider.createSession(payment, tx);
    expect(mockPaymentSession.create).toHaveBeenCalledWith({
      data: { paymentId: 'attempt' },
    });
    expect(provider.redirectUrl(payment)).toBe('/payment/mock/attempt');
    await expect(provider.queryStatus(payment, tx)).resolves.toBeNull();
    await provider.expireSession(payment, tx);
    expect(mockPaymentSession.updateMany).toHaveBeenCalledWith({
      where: { paymentId: 'attempt', outcome: null },
      data: { outcome: 'EXPIRED', decidedAt: currentTime },
    });
    await expect(provider.queryStatus(payment, tx)).resolves.toMatchObject({
      id: event.id,
      reference,
      amount: event.amount,
      outcome: 'EXPIRED',
    });
  });
});

it.each([
  ['PENDING', true, false],
  ['PROCESSING', true, false],
  ['SUCCEEDED', false, false],
  ['FAILED', false, true],
  ['CANCELED', false, true],
  ['EXPIRED', false, false],
  ['REFUNDED', false, false],
] as const)(
  'payment state %s has expected event and retry eligibility',
  (status, active, retryable) => {
    expect(isActivePayment(status)).toBe(active);
    expect(isRetryablePayment(status)).toBe(retryable);
  },
);
