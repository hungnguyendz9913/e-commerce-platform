import type { DatabaseService } from '@e-commerce-platform/database';
import { OrderRepository } from './order.repository';

const timestamp = new Date('2026-11-30T01:00:00Z');

function payment(attempt: number) {
  return {
    id: `payment-${attempt}`,
    provider: 'MOCK',
    attempt,
    method: 'WALLET',
    status: 'SUCCEEDED',
    amount: 15000,
    currency: 'VND',
    createdAt: timestamp,
    expiresAt: timestamp,
    history: [
      { fromStatus: 'PROCESSING', toStatus: 'SUCCEEDED', createdAt: timestamp },
      { fromStatus: null, toStatus: 'PENDING', createdAt: timestamp },
    ],
    transactions: [{ externalTransactionId: 'charge-reference' }],
  };
}

function fixture() {
  const database = {
    order: { findFirst: jest.fn() },
    payment: { findFirst: jest.fn(), findMany: jest.fn() },
  };
  const repository = new OrderRepository(
    database as unknown as DatabaseService,
  );
  return { database, repository };
}

it('returns a bounded first page with a compatible latest payment summary', async () => {
  const { database, repository } = fixture();
  database.order.findFirst.mockResolvedValue({
    id: 'order',
    payments: Array.from({ length: 21 }, (_, index) => payment(21 - index)),
  });

  const order = await repository.getMyOrderDetail('owner', 'order');

  expect(database.order.findFirst).toHaveBeenCalledWith(
    expect.objectContaining({
      where: { userId: 'owner', id: 'order' },
    }),
  );
  expect(order?.payments).toEqual([
    { id: 'payment-21', provider: 'MOCK', status: 'SUCCEEDED' },
  ]);
  expect(order?.paymentHistory.nextCursor).toBe('payment-2');
  expect(order?.paymentHistory.attempts).toHaveLength(20);
  expect(order?.paymentHistory.attempts[0]).toEqual({
    id: 'payment-21',
    attempt: 21,
    method: 'WALLET',
    status: 'SUCCEEDED',
    amount: '15000.00',
    currency: 'VND',
    createdAt: timestamp,
    expiresAt: timestamp,
    transactionReference: 'charge-reference',
    history: [
      { fromStatus: null, toStatus: 'PENDING', createdAt: timestamp },
      { fromStatus: 'PROCESSING', toStatus: 'SUCCEEDED', createdAt: timestamp },
    ],
  });
});

it('returns an empty history for COD and preserves missing-order behavior', async () => {
  const { database, repository } = fixture();
  database.order.findFirst
    .mockResolvedValueOnce({ id: 'cod-order', payments: [] })
    .mockResolvedValueOnce(null);
  await expect(
    repository.getMyOrderDetail('owner', 'cod-order'),
  ).resolves.toEqual({
    id: 'cod-order',
    payments: [],
    paymentHistory: { attempts: [], nextCursor: null },
  });
  await expect(
    repository.getMyOrderDetail('owner', 'gone'),
  ).resolves.toBeNull();
});

it.each([
  [3, { OR: [{ attempt: { lt: 3 } }, { attempt: null }] }],
  [
    null,
    {
      attempt: null,
      OR: [
        { createdAt: { lt: timestamp } },
        { createdAt: timestamp, id: { lt: 'cursor' } },
      ],
    },
  ],
])(
  'continues within the owned order after attempt %s',
  async (attempt, older) => {
    const { database, repository } = fixture();
    database.payment.findFirst.mockResolvedValue({
      id: 'cursor',
      attempt,
      createdAt: timestamp,
    });
    database.payment.findMany.mockResolvedValue([
      { ...payment(1), transactions: [] },
    ]);
    const scope = {
      orderId: 'order',
      order: { userId: 'owner' },
      provider: { not: 'COD' },
    };

    const page = await repository.getMyOrderPaymentHistory(
      'owner',
      'order',
      'cursor',
    );

    expect(page?.nextCursor).toBeNull();
    expect(page?.attempts[0].transactionReference).toBeNull();
    expect(database.payment.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { ...scope, id: 'cursor' },
      }),
    );
    expect(database.payment.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { ...scope, ...older },
        take: 21,
      }),
    );
  },
);

it('does not query a history page for an unknown or out-of-scope cursor', async () => {
  const { database, repository } = fixture();
  database.payment.findFirst.mockResolvedValue(null);
  await expect(
    repository.getMyOrderPaymentHistory('owner', 'order', 'cursor'),
  ).resolves.toBeNull();
  expect(database.payment.findMany).not.toHaveBeenCalled();
});
