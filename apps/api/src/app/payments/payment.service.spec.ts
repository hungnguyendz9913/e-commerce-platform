import {
  BadRequestException,
  UnprocessableEntityException,
} from '@nestjs/common';
import type {
  DatabaseService,
  TransactionClient,
  TransactionService,
} from '@e-commerce-platform/database';
import type { MockPaymentProvider } from './mock-payment.provider';
import { PaymentAttemptService } from './payment-attempt.service';
import { PaymentReservationService } from './payment-reservation.service';
import { PaymentService } from './payment.service';
import type { ProviderPaymentEvent } from './payment-provider';

function fixture() {
  const deadline = new Date(Date.now() + 900_000);
  const order = {
    id: 'order',
    orderNumber: 'ORD-TEST',
    userId: 'owner',
    status: 'PENDING',
    paymentStatus: 'PENDING',
    paymentDeadline: deadline,
    totalAmount: 50000,
    items: [],
    payments: [{ id: 'payment' }],
  };
  const payment = {
    id: 'payment',
    orderId: order.id,
    order,
    provider: 'MOCK',
    method: 'WALLET',
    amount: 50000,
    currency: 'VND',
    externalPaymentId: 'mock_reference',
    status: 'PENDING',
    createdAt: new Date(Date.now() - 1000),
    attempt: 1,
    expiresAt: deadline,
  };
  const event: ProviderPaymentEvent = {
    id: 'mock_event_payment',
    reference: payment.externalPaymentId,
    currency: 'VND',
    amount: '50000.00',
    occurredAt: new Date().toISOString(),
    outcome: 'SUCCEEDED',
  };
  const tx = {
    $queryRaw: jest.fn(),
    order: {
      findUnique: jest.fn().mockResolvedValue(order),
      update: jest.fn(),
    },
    payment: {
      create: jest.fn().mockResolvedValue(payment),
      update: jest.fn().mockResolvedValue(payment),
      findUnique: jest.fn().mockResolvedValue(payment),
      findUniqueOrThrow: jest.fn().mockResolvedValue(payment),
      findFirst: jest.fn().mockResolvedValue(payment),
      findMany: jest.fn().mockResolvedValue([payment]),
    },
    paymentWebhookEvent: {
      createMany: jest.fn().mockResolvedValue({ count: 1 }),
      findUniqueOrThrow: jest
        .fn()
        .mockResolvedValue({ paymentId: payment.id, payload: event }),
      update: jest.fn(),
    },
    orderStatusHistory: { create: jest.fn() },
    voucherRedemption: { updateMany: jest.fn() },
    paymentTransaction: { create: jest.fn() },
  };
  const mock = {
    enabled: true,
    assertEnabled: jest.fn(),
    verifyEvent: jest.fn().mockReturnValue(event),
    redirectUrl: jest.fn().mockReturnValue('/payment/mock/payment'),
    createReference: jest.fn().mockReturnValue('mock_retry'),
    createSession: jest.fn(),
    recordOutcome: jest.fn().mockResolvedValue(event),
    queryStatus: jest.fn().mockResolvedValue(event),
    expireSession: jest.fn(),
    signedEvent: jest.fn().mockReturnValue({
      body: Buffer.from('{}'),
      signature: 'signature',
      timestamp: 'timestamp',
    }),
  };
  const inventory = { restoreStockForCanceledOrder: jest.fn() };
  const transactions = { run: jest.fn((callback) => callback(tx)) };
  const provider = mock as unknown as MockPaymentProvider;
  const attempts = new PaymentAttemptService(provider);
  const reservation = new PaymentReservationService(
    inventory as unknown as ConstructorParameters<
      typeof PaymentReservationService
    >[0],
    attempts,
    provider,
  );
  const service = new PaymentService(
    tx as unknown as DatabaseService,
    transactions as unknown as TransactionService,
    provider,
    attempts,
    reservation,
  );
  return { order, payment, event, tx, service, mock, inventory, reservation };
}

it('reports the owned attempt and reuses an active initiation', async () => {
  const { service, order, payment, tx } = fixture();
  await expect(service.getStatus('owner', payment.id)).resolves.toMatchObject({
    status: 'PENDING',
    orderPaymentStatus: 'PENDING',
    paymentUrl: '/payment/mock/payment',
    canRetry: false,
  });
  await expect(service.create('owner', order.id)).resolves.toMatchObject({
    payment,
  });
  expect(tx.payment.create).not.toHaveBeenCalled();
});

it('keeps a superseded failure read-only while its order is processing or paid', async () => {
  const { service, order, payment } = fixture();
  payment.status = 'FAILED';
  order.payments = [{ id: 'newer-payment' }];
  order.paymentStatus = 'PROCESSING';
  await expect(service.getStatus('owner', payment.id)).resolves.toMatchObject({
    status: 'FAILED',
    orderPaymentStatus: 'PROCESSING',
    orderPaymentPending: true,
    isLatestAttempt: false,
    canRetry: false,
    paymentUrl: null,
  });

  order.paymentStatus = 'SUCCEEDED';
  await expect(service.getStatus('owner', payment.id)).resolves.toMatchObject({
    status: 'FAILED',
    orderPaymentStatus: 'SUCCEEDED',
    orderPaymentPending: false,
    canRetry: false,
    paymentUrl: null,
  });
});

it('keeps polling eligible until a past-due order is closed and hides its actions immediately', async () => {
  const { service, order, payment } = fixture();
  payment.status = 'FAILED';
  order.paymentStatus = 'FAILED';
  order.paymentDeadline = new Date(0);
  await expect(service.getStatus('owner', payment.id)).resolves.toMatchObject({
    orderPaymentPending: true,
    canRetry: false,
    paymentUrl: null,
  });
  order.status = 'CANCELED';
  order.paymentStatus = 'EXPIRED';
  await expect(service.getStatus('owner', payment.id)).resolves.toMatchObject({
    status: 'FAILED',
    orderPaymentStatus: 'EXPIRED',
    orderPaymentPending: false,
    canRetry: false,
    paymentUrl: null,
  });
});

it('creates a new numbered attempt only for a retryable payment within the order deadline', async () => {
  const { service, order, payment, tx, mock } = fixture();
  payment.status = 'FAILED';
  await expect(service.getStatus('owner', payment.id)).resolves.toMatchObject({
    status: 'FAILED',
    paymentUrl: null,
    canRetry: true,
  });
  await service.create('owner', order.id, payment.id);
  expect(tx.payment.create).toHaveBeenCalledWith(
    expect.objectContaining({
      data: expect.objectContaining({
        attempt: 2,
        amount: order.totalAmount,
        currency: 'VND',
      }),
    }),
  );
  expect(mock.createSession).toHaveBeenCalled();
  order.paymentDeadline = new Date(0);
  await expect(service.create('owner', order.id)).rejects.toThrow(
    UnprocessableEntityException,
  );
});

it('commits the simulated outcome and applies a verified event once', async () => {
  const { service, payment, tx, mock } = fixture();
  await service.simulate('owner', payment.id, 'SUCCEEDED');
  expect(mock.recordOutcome).toHaveBeenCalledWith(
    payment,
    'SUCCEEDED',
    expect.any(Date),
    tx,
  );
  expect(mock.verifyEvent).toHaveBeenCalled();
  expect(
    tx.order.update.mock.calls.map(([input]) => input.data.paymentStatus),
  ).toEqual(['PROCESSING', 'SUCCEEDED']);
  expect(tx.paymentTransaction.create).toHaveBeenCalledTimes(1);

  tx.paymentWebhookEvent.createMany.mockResolvedValueOnce({ count: 0 });
  await expect(service.webhook(Buffer.from(''), '', '')).resolves.toEqual({
    result: 'duplicate',
  });
  expect(tx.paymentTransaction.create).toHaveBeenCalledTimes(1);
});

it('rejects a signed payload whose terms differ from the attempt and audits late events', async () => {
  const { service, payment, mock, event, tx } = fixture();
  mock.verifyEvent.mockReturnValueOnce({ ...event, amount: '100.00' });
  await expect(service.webhook(Buffer.from(''), '', '')).rejects.toThrow(
    BadRequestException,
  );
  expect(tx.paymentWebhookEvent.createMany).not.toHaveBeenCalled();
  payment.status = 'CANCELED';
  await expect(service.webhook(Buffer.from(''), '', '')).resolves.toEqual({
    result: 'ignored',
  });
  expect(tx.paymentWebhookEvent.update).toHaveBeenCalledWith(
    expect.objectContaining({
      data: expect.objectContaining({ processingStatus: 'IGNORED' }),
    }),
  );
  expect(tx.order.update).not.toHaveBeenCalled();
});

it('reconciles provider success in the same transaction', async () => {
  const { service, order, tx, mock } = fixture();
  await service.reconcileOrder(order.id);
  expect(mock.queryStatus).toHaveBeenCalled();
  expect(tx.order.update).toHaveBeenCalledWith({
    where: { id: order.id },
    data: { paymentStatus: 'SUCCEEDED' },
  });
});

it('expires an abandoned payment and releases its reservations', async () => {
  const { service, order, payment, tx, mock, inventory } = fixture();
  order.paymentDeadline = new Date(0);
  mock.queryStatus.mockResolvedValueOnce(null);
  await service.reconcileOrder(order.id);
  expect(mock.expireSession).toHaveBeenCalledWith(payment, tx);
  expect(tx.order.update).toHaveBeenCalledWith({
    where: { id: order.id },
    data: { status: 'CANCELED', paymentStatus: 'EXPIRED' },
  });
  expect(inventory.restoreStockForCanceledOrder).toHaveBeenCalledWith(
    order,
    tx,
  );
  expect(tx.voucherRedemption.updateMany).toHaveBeenCalledTimes(1);
});

it('cancels active attempts and releases a payment voucher', async () => {
  const { reservation, order, payment, tx, mock } = fixture();
  await reservation.cancelOrderPayment(
    order.id,
    tx as unknown as TransactionClient,
  );
  expect(mock.recordOutcome).toHaveBeenCalledWith(
    payment,
    'CANCELED',
    expect.any(Date),
    tx,
  );
  expect(tx.order.update).toHaveBeenCalledWith({
    where: { id: order.id },
    data: { paymentStatus: 'CANCELED' },
  });
});

it('rejects absent or foreign payment resources without creating attempts', async () => {
  const { service, tx, order } = fixture();
  tx.payment.findFirst.mockResolvedValueOnce(null);
  await expect(service.getStatus('stranger', 'payment')).rejects.toThrow(
    'Payment not found',
  );
  expect(tx.payment.findFirst).toHaveBeenCalledWith(
    expect.objectContaining({
      where: { id: 'payment', order: { userId: 'stranger' } },
    }),
  );
  await expect(service.create('stranger', order.id)).rejects.toThrow(
    'Online order not found',
  );
  tx.order.findUnique.mockResolvedValueOnce(null);
  await expect(service.create('owner', 'missing')).rejects.toThrow(
    'Order not found',
  );
  expect(tx.payment.create).not.toHaveBeenCalled();
});

it.each(['EXPIRED', 'SUCCEEDED', 'REFUNDED'])(
  'rejects retrying terminal attempt %s without new writes',
  async (status) => {
    const { service, payment, order, tx } = fixture();
    payment.status = status;
    await expect(service.create('owner', order.id, payment.id)).rejects.toThrow(
      'cannot be retried',
    );
    expect(tx.payment.create).not.toHaveBeenCalled();
  },
);

it('requires the current failed attempt ID for retries', async () => {
  const { service, payment, order, tx } = fixture();
  payment.status = 'FAILED';
  await expect(service.create('owner', order.id)).rejects.toThrow(
    'Retry requires the previous payment ID',
  );
  await expect(service.create('owner', order.id, 'superseded')).rejects.toThrow(
    'already changed',
  );
  expect(tx.payment.create).not.toHaveBeenCalled();
});

it('rejects unknown webhook references before opening an order transaction', async () => {
  const { service, tx } = fixture();
  tx.payment.findUnique.mockResolvedValue(null);
  await expect(service.webhook(Buffer.from('{}'), '', '')).rejects.toThrow(
    'Unknown payment reference',
  );
  expect(tx.order.findUnique).not.toHaveBeenCalled();
  expect(tx.paymentWebhookEvent.createMany).not.toHaveBeenCalled();
});

it.each(['payment', 'outcome', 'time'])(
  'rejects event identifier reuse with changed %s',
  async (change) => {
    const { service, tx, event } = fixture();
    tx.paymentWebhookEvent.createMany.mockResolvedValue({ count: 0 });
    tx.paymentWebhookEvent.findUniqueOrThrow.mockResolvedValue({
      paymentId: change === 'payment' ? 'foreign' : 'payment',
      payload: {
        ...event,
        ...(change === 'outcome' ? { outcome: 'FAILED' } : {}),
        ...(change === 'time' ? { occurredAt: new Date(0).toISOString() } : {}),
      },
    });
    await expect(service.webhook(Buffer.from('{}'), '', '')).rejects.toThrow(
      'identifier has already been used',
    );
    expect(tx.paymentTransaction.create).not.toHaveBeenCalled();
  },
);

it.each(['FAILED', 'CANCELED', 'EXPIRED'] as const)(
  'applies verified %s without recording a charge',
  async (outcome) => {
    const { service, tx, mock, event, inventory } = fixture();
    mock.verifyEvent.mockReturnValue({ ...event, outcome });
    await expect(service.webhook(Buffer.from('{}'), '', '')).resolves.toEqual({
      result: 'processed',
    });
    expect(tx.paymentTransaction.create).not.toHaveBeenCalled();
    expect(tx.order.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ paymentStatus: outcome }),
      }),
    );
    expect(inventory.restoreStockForCanceledOrder).toHaveBeenCalledTimes(
      outcome === 'EXPIRED' ? 1 : 0,
    );
  },
);

it('leaves completed orders and absent attempts untouched during reconciliation', async () => {
  const { service, order, tx, mock } = fixture();
  order.status = 'CANCELED';
  await service.reconcileOrder(order.id);
  expect(mock.queryStatus).not.toHaveBeenCalled();
  order.status = 'PENDING';
  tx.payment.findFirst.mockResolvedValue(null);
  await service.reconcileOrder(order.id);
  expect(tx.order.update).not.toHaveBeenCalled();
});
