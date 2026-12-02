import { createHmac } from 'node:crypto';
import fc from 'fast-check';
import { BadRequestException, UnauthorizedException } from '@nestjs/common';
import { MockPaymentProvider } from './mock-payment.provider';
import type { ProviderPaymentEvent } from './payment-provider';
const now = new Date('2026-12-01T12:00:00.000Z');
const secret = 'ab'.repeat(32);
const event: ProviderPaymentEvent = {
  id: 'mock_event_a',
  reference: 'mock_a',
  amount: '100.00',
  currency: 'VND',
  outcome: 'SUCCEEDED',
  occurredAt: now.toISOString(),
};
function signed(value: unknown, time = now.getTime()) {
  const body = Buffer.from(
    typeof value === 'string' ? value : JSON.stringify(value),
  );
  const timestamp = String(Math.floor(time / 1000));
  const signature = createHmac('sha256', Buffer.from(secret, 'hex'))
    .update(timestamp)
    .update('.')
    .update(body)
    .digest('hex');
  return { body, timestamp, signature };
}
beforeEach(() => {
  jest.replaceProperty(process, 'env', {
    ...process.env,
    PAYMENT_MOCK_ENABLED: 'true',
    PAYMENT_MOCK_SIGNING_SECRET: secret,
  });
  delete process.env.PAYMENT_MOCK_TTL_SECONDS;
  jest.useFakeTimers().setSystemTime(now);
});
afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});
it('signs the exact timestamp separator and original bytes with the decoded key', () => {
  const provider = new MockPaymentProvider();
  expect(provider.signedEvent(event)).toEqual(signed(event));
  const { body, signature, timestamp } = signed(event);
  expect(provider.verifyEvent(body, signature, timestamp)).toEqual(event);
  expect(provider.deadline()).toEqual(new Date(now.getTime() + 900000));
});
it.each([5, 3600])('accepts the configuration boundary TTL %s', (ttl) => {
  process.env.PAYMENT_MOCK_TTL_SECONDS = String(ttl);
  expect(new MockPaymentProvider().deadline(1000)).toEqual(
    new Date(1000 + ttl * 1000),
  );
});
it.each(['4', '3601', '5.5', 'NaN', '-1'])('rejects invalid TTL %s', (ttl) => {
  process.env.PAYMENT_MOCK_TTL_SECONDS = ttl;
  expect(() => new MockPaymentProvider()).toThrow('PAYMENT_MOCK_TTL_SECONDS');
});
it.each([-300000, 300000])(
  'accepts a signature at the exact clock window %s',
  (delta) => {
    const provider = new MockPaymentProvider();
    const { body, signature, timestamp } = signed(event, now.getTime() + delta);
    expect(provider.verifyEvent(body, signature, timestamp)).toEqual(event);
  },
);
it.each([
  null,
  [],
  {},
  '{',
  { ...event, extra: 'mass-assignment' },
  { ...event, id: 1 },
  { ...event, id: 'invalid' },
  { ...event, reference: 'invalid' },
  { ...event, reference: 1 },
  { ...event, amount: 100 },
  { ...event, amount: '-1.00' },
  { ...event, amount: '12345678901.00' },
  { ...event, currency: 'vnd' },
  { ...event, currency: 1 },
  { ...event, occurredAt: 1 },
  { ...event, occurredAt: 'not-a-date' },
  { ...event, occurredAt: '2026-02-30T12:00:00.000Z' },
  { ...event, occurredAt: '2026-12-01T12:05:00.001Z' },
  { ...event, outcome: 'REFUNDED' },
])('rejects correctly signed but malformed payload %#', (value) => {
  const provider = new MockPaymentProvider();
  const { body, signature, timestamp } = signed(value);
  expect(() => provider.verifyEvent(body, signature, timestamp)).toThrow(
    BadRequestException,
  );
});
it('rejects oversized and non-buffer bodies, malformed timestamps and wrong valid-length signatures', () => {
  const provider = new MockPaymentProvider();
  const { body, signature, timestamp } = signed(event);
  expect(() =>
    provider.verifyEvent(Buffer.alloc(4097), signature, timestamp),
  ).toThrow(UnauthorizedException);
  expect(() =>
    provider.verifyEvent('{}' as never, signature, timestamp),
  ).toThrow(UnauthorizedException);
  expect(() => provider.verifyEvent(body, '00'.repeat(32), timestamp)).toThrow(
    UnauthorizedException,
  );
  expect(() => provider.verifyEvent(body, signature, 'x'.repeat(10))).toThrow(
    UnauthorizedException,
  );
});
it('rejects altered payment bytes for reproducibly generated amounts', () => {
  const provider = new MockPaymentProvider();
  fc.assert(
    fc.property(fc.integer({ min: 1, max: 1000000000 }), (amount) => {
      const original = { ...event, amount: `${amount}.00` };
      const { signature, timestamp } = signed(original);
      const tampered = Buffer.from(
        JSON.stringify({ ...original, amount: `${amount + 1}.00` }),
      );
      expect(() =>
        provider.verifyEvent(tampered, signature, timestamp),
      ).toThrow(UnauthorizedException);
    }),
    {
      seed: Number(process.env.FC_SEED ?? 20261201),
      numRuns: 100,
      ...(process.env.FC_PATH ? { path: process.env.FC_PATH } : {}),
    },
  );
});
it('returns no provider event until all persisted outcome fields and the reference exist', async () => {
  const provider = new MockPaymentProvider();
  for (const session of [
    null,
    { outcome: null, decidedAt: now },
    { outcome: 'SUCCEEDED', decidedAt: null },
  ]) {
    const tx = {
      mockPaymentSession: { findUnique: jest.fn().mockResolvedValue(session) },
    };
    await expect(
      provider.queryStatus(
        { externalPaymentId: 'mock_a' } as never,
        tx as never,
      ),
    ).resolves.toBeNull();
  }
  const tx = {
    mockPaymentSession: {
      findUnique: jest
        .fn()
        .mockResolvedValue({ outcome: 'SUCCEEDED', decidedAt: now }),
    },
  };
  await expect(
    provider.queryStatus({ externalPaymentId: null } as never, tx as never),
  ).resolves.toBeNull();
});
