import { createHmac, randomUUID } from 'node:crypto';
import type { APIRequestContext } from '@playwright/test';
// eslint-disable-next-line @nx/enforce-module-boundaries
import { PaymentReconciler } from '../../../api/src/app/payments/payment-reconciler';
// eslint-disable-next-line @nx/enforce-module-boundaries
import { PaymentService } from '../../../api/src/app/payments/payment.service';
import {
  addToCart,
  checkoutPayload,
  expect,
  expectStatus,
  test,
} from './support/fixtures';

type Payment = {
  id: string;
  externalPaymentId: string;
  amount: string;
  createdAt: string;
};
type Event = {
  id: string;
  reference: string;
  amount: string;
  currency: string;
  outcome: string;
  occurredAt: string;
};

async function checkout(
  api: APIRequestContext,
  productId: string,
  voucherCode?: string,
) {
  await addToCart(api, productId);
  const response = await api.post('/api/checkout', {
    data: { ...checkoutPayload, paymentProvider: 'MOCK', voucherCode },
  });
  await expectStatus(response, 201);
  return response.json() as Promise<{
    order: { id: string };
    payment: Payment;
    paymentUrl: string;
  }>;
}

function eventFor(payment: Payment, changes: Partial<Event> = {}): Event {
  return {
    id: `mock_event_${randomUUID()}`,
    reference: payment.externalPaymentId,
    amount: Number(payment.amount).toFixed(2),
    currency: 'VND',
    outcome: 'SUCCEEDED',
    occurredAt: new Date().toISOString(),
    ...changes,
  };
}

function send(
  api: APIRequestContext,
  event: Event,
  options: { timestamp?: number; signature?: string } = {},
) {
  const data = JSON.stringify(event);
  const timestamp = String(options.timestamp ?? Math.floor(Date.now() / 1000));
  const signature =
    options.signature ??
    createHmac(
      'sha256',
      Buffer.from(process.env.PAYMENT_MOCK_SIGNING_SECRET!, 'hex'),
    )
      .update(timestamp)
      .update('.')
      .update(data)
      .digest('hex');
  return api.post('/api/payments/webhook/mock', {
    headers: {
      'content-type': 'application/json',
      'x-payment-signature': signature,
      'x-payment-timestamp': timestamp,
    },
    data,
  });
}

test('delivers a simulated success, enforces ownership and gates admin fulfillment', async ({
  account,
  product,
  db,
  guest,
}) => {
  const customer = await account('Demo buyer');
  const another = await account('Other buyer');
  const admin = await account('Payment admin', 'admin');
  const item = await product('Demo product');
  const { order, payment } = await checkout(customer.api, item.id);
  await expectStatus(
    await guest.get(`/api/payments/${payment.id}/status`),
    401,
  );
  await expectStatus(
    await another.api.get(`/api/payments/${payment.id}/status`),
    404,
  );
  await expectStatus(
    await another.api.post(`/api/payments/mock/${payment.id}/outcome`, {
      data: { outcome: 'SUCCEEDED' },
    }),
    404,
  );
  await expectStatus(
    await admin.api.patch(`/api/admin/orders/${order.id}/status`, {
      data: { status: 'PROCESSING' },
    }),
    422,
  );

  const result = await customer.api.post(
    `/api/payments/mock/${payment.id}/outcome`,
    { data: { outcome: 'SUCCEEDED' } },
  );
  await expectStatus(result, 200);
  expect(await result.json()).toMatchObject({
    status: 'SUCCEEDED',
    orderPaymentStatus: 'SUCCEEDED',
  });
  await expectStatus(
    await customer.api.post(`/api/orders/${order.id}/cancel`, { data: {} }),
    422,
  );
  for (const status of ['PROCESSING', 'SHIPPED', 'DELIVERED']) {
    await expectStatus(
      await admin.api.patch(`/api/admin/orders/${order.id}/status`, {
        data: { status },
      }),
      200,
    );
  }
  await expectStatus(
    await admin.api.patch(`/api/admin/orders/${order.id}/status`, {
      data: { status: 'REFUNDED' },
    }),
    422,
  );

  const adminOrder = await admin.api.get(`/api/admin/orders/${order.id}`);
  await expectStatus(adminOrder, 200);
  expect(await adminOrder.json()).toMatchObject({
    paymentStatus: 'SUCCEEDED',
    payments: [
      {
        id: payment.id,
        status: 'SUCCEEDED',
        attempt: 1,
        transactions: [{ externalTransactionId: payment.externalPaymentId }],
        history: expect.arrayContaining([
          expect.objectContaining({ toStatus: 'SUCCEEDED' }),
        ]),
      },
    ],
  });
  expect(
    await db.paymentStatusHistory.findMany({
      where: { paymentId: payment.id },
      orderBy: { createdAt: 'asc' },
    }),
  ).toEqual(
    expect.arrayContaining(
      ['PENDING', 'PROCESSING', 'SUCCEEDED'].map((toStatus) =>
        expect.objectContaining({ toStatus }),
      ),
    ),
  );
  expect(
    await db.inventoryItem.findUnique({ where: { productId: item.id } }),
  ).toMatchObject({ stockQuantity: 4 });
});

test('accepts one concurrent success and keeps duplicate or out-of-order events inert', async ({
  account,
  product,
  db,
  guest,
}) => {
  const customer = await account('Duplicate buyer');
  const { order, payment } = await checkout(
    customer.api,
    (await product('Headphones')).id,
  );
  const event = eventFor(payment);
  const replies = await Promise.all([
    send(guest, event),
    send(guest, event),
    send(guest, eventFor(payment)),
  ]);
  const values = await Promise.all(
    replies.map(async (reply) => {
      await expectStatus(reply, 200);
      return (await reply.json()).result;
    }),
  );
  expect(values.sort()).toEqual(['duplicate', 'ignored', 'processed']);
  const lateFailure = await send(
    guest,
    eventFor(payment, { outcome: 'FAILED' }),
  );
  expect(await lateFailure.json()).toEqual({ result: 'ignored' });
  expect(
    await db.paymentTransaction.count({ where: { paymentId: payment.id } }),
  ).toBe(1);
  expect(
    await db.paymentWebhookEvent.count({ where: { paymentId: payment.id } }),
  ).toBe(3);
  expect(await db.order.findUnique({ where: { id: order.id } })).toMatchObject({
    paymentStatus: 'SUCCEEDED',
  });
});

test('rejects invalid signatures, replay timestamps and mismatched or malformed events', async ({
  account,
  product,
  db,
  guest,
}) => {
  const customer = await account('Signature buyer');
  const { order, payment } = await checkout(
    customer.api,
    (await product('Monitor')).id,
  );
  await expectStatus(
    await send(guest, eventFor(payment), { signature: '0'.repeat(64) }),
    401,
  );
  await expectStatus(
    await send(guest, eventFor(payment), {
      timestamp: Math.floor(Date.now() / 1000) - 301,
    }),
    401,
  );
  for (const change of [
    { amount: '1.00' },
    { currency: 'USD' },
    { reference: 'mock_unknown' },
    { outcome: 'PAY' },
    { amount: 'NaN' },
  ]) {
    await expectStatus(await send(guest, eventFor(payment, change)), 400);
  }
  expect(await db.paymentWebhookEvent.count()).toBe(0);
  expect(await db.order.findUnique({ where: { id: order.id } })).toMatchObject({
    paymentStatus: 'PENDING',
  });
});

test('retains reservations through failures and makes simultaneous retry idempotent', async ({
  account,
  product,
  db,
  guest,
  voucher,
}) => {
  const customer = await account('Retry buyer');
  const item = await product('Phone with discount');
  const discount = await voucher('RETRYMOCK');
  const { order, payment } = await checkout(
    customer.api,
    item.id,
    discount.code,
  );
  const failed = await customer.api.post(
    `/api/payments/mock/${payment.id}/outcome`,
    { data: { outcome: 'FAILED' } },
  );
  await expectStatus(failed, 200);
  expect(await failed.json()).toMatchObject({
    status: 'FAILED',
    canRetry: true,
  });
  const retries = await Promise.all(
    Array.from({ length: 3 }, () =>
      customer.api.post('/api/payments/create', {
        data: { orderId: order.id, retryOf: payment.id },
      }),
    ),
  );
  for (const retry of retries) await expectStatus(retry, 201);
  const values = await Promise.all(retries.map((retry) => retry.json()));
  const next = values[0].payment;
  expect(values.map((value) => value.payment.id)).toEqual([
    next.id,
    next.id,
    next.id,
  ]);
  expect(next).toMatchObject({
    orderId: order.id,
    attempt: 2,
    amount: payment.amount,
    currency: 'VND',
  });
  expect(await db.payment.count({ where: { orderId: order.id } })).toBe(2);

  expect(await (await send(guest, eventFor(payment))).json()).toEqual({
    result: 'ignored',
  });
  expect(
    await (await send(guest, eventFor(next, { outcome: 'FAILED' }))).json(),
  ).toEqual({
    result: 'processed',
  });
  await expectStatus(
    await customer.api.post('/api/payments/create', {
      data: { orderId: order.id, retryOf: payment.id },
    }),
    409,
  );
  expect(await db.payment.count({ where: { orderId: order.id } })).toBe(2);
  const third = await customer.api.post('/api/payments/create', {
    data: { orderId: order.id, retryOf: next.id },
  });
  await expectStatus(third, 201);
  const { payment: current } = await third.json();
  expect(await (await send(guest, eventFor(current))).json()).toEqual({
    result: 'processed',
  });
  expect(
    await db.voucherRedemption.findUnique({ where: { orderId: order.id } }),
  ).toMatchObject({ releasedAt: null });
  expect(
    await db.inventoryMovement.count({
      where: { productId: item.id, movementType: 'SALE' },
    }),
  ).toBe(1);
});

test('returns customer-safe failed and paid attempts together and rejects cross-account reads', async ({
  account,
  db,
  product,
}) => {
  const customer = await account('History buyer');
  const other = await account('Other history buyer');
  const item = await product('Payment history item');
  const { order, payment } = await checkout(customer.api, item.id);
  await expectStatus(
    await customer.api.post(`/api/payments/mock/${payment.id}/outcome`, {
      data: { outcome: 'FAILED' },
    }),
    200,
  );
  const retry = await customer.api.post('/api/payments/create', {
    data: { orderId: order.id, retryOf: payment.id },
  });
  await expectStatus(retry, 201);
  const { payment: paid } = await retry.json();
  await expectStatus(
    await customer.api.post(`/api/payments/mock/${paid.id}/outcome`, {
      data: { outcome: 'SUCCEEDED' },
    }),
    200,
  );
  await db.paymentTransaction.update({
    where: { externalTransactionId: paid.externalPaymentId },
    data: { rawPayload: { token: 'provider-secret-test-value' } },
  });

  const detail = await customer.api.get(`/api/orders/${order.id}`);
  await expectStatus(detail, 200);
  const body = await detail.json();
  expect(body.paymentStatus).toBe('SUCCEEDED');
  expect(body.payments).toEqual([
    { id: paid.id, provider: 'MOCK', status: 'SUCCEEDED' },
  ]);
  const history = (status: string) =>
    expect.arrayContaining([
      { fromStatus: null, toStatus: 'PENDING', createdAt: expect.any(String) },
      {
        fromStatus: 'PENDING',
        toStatus: 'PROCESSING',
        createdAt: expect.any(String),
      },
      {
        fromStatus: 'PROCESSING',
        toStatus: status,
        createdAt: expect.any(String),
      },
    ]);
  const terms = {
    method: 'WALLET',
    amount: Number(payment.amount).toFixed(2),
    currency: 'VND',
    createdAt: expect.any(String),
    expiresAt: expect.any(String),
  };
  expect(body.paymentHistory).toEqual({
    attempts: [
      {
        ...terms,
        id: paid.id,
        attempt: 2,
        status: 'SUCCEEDED',
        transactionReference: paid.externalPaymentId,
        history: history('SUCCEEDED'),
      },
      {
        ...terms,
        id: payment.id,
        attempt: 1,
        status: 'FAILED',
        transactionReference: null,
        history: history('FAILED'),
      },
    ],
    nextCursor: null,
  });
  expect(JSON.stringify(body)).not.toContain('provider-secret-test-value');
  await expectStatus(await other.api.get(`/api/orders/${order.id}`), 404);
  await expectStatus(
    await other.api.get(`/api/orders/${order.id}/payment-history`, {
      params: { before: paid.id },
    }),
    404,
  );
  const otherOrder = await checkout(other.api, item.id);
  await expectStatus(
    await other.api.get(`/api/orders/${otherOrder.order.id}/payment-history`, {
      params: { before: paid.id },
    }),
    404,
  );
});

test('paginates through numbered attempts and legacy attempts with a stable cursor', async ({
  account,
  db,
  product,
}) => {
  const customer = await account('Many attempts buyer');
  const { order, payment } = await checkout(
    customer.api,
    (await product('Many attempts item')).id,
  );
  const checkoutPayment = await db.payment.findUniqueOrThrow({
    where: { id: payment.id },
  });
  const makeFailedAttempt = (attempt: number) => ({
    orderId: order.id,
    provider: 'MOCK' as const,
    method: 'WALLET' as const,
    status: 'FAILED' as const,
    currency: 'VND',
    amount: checkoutPayment.amount,
    expiresAt: checkoutPayment.expiresAt,
    attempt,
    externalPaymentId: `mock_${randomUUID()}`,
  });
  await db.payment.update({
    where: { id: payment.id },
    data: { status: 'FAILED' },
  });
  await db.payment.createMany({
    data: Array.from({ length: 24 }, (_, index) =>
      makeFailedAttempt(index + 2),
    ),
  });
  const legacy = await db.payment.create({
    data: {
      orderId: order.id,
      provider: 'MOMO',
      method: 'WALLET',
      status: 'FAILED',
      amount: checkoutPayment.amount,
    },
  });

  const detail = await customer.api.get(`/api/orders/${order.id}`);
  await expectStatus(detail, 200);
  const { paymentHistory, payments } = await detail.json();
  const firstPageNumbers = Array.from({ length: 20 }, (_, index) => 25 - index);
  expect(
    paymentHistory.attempts.map((row: { attempt: number }) => row.attempt),
  ).toEqual(firstPageNumbers);
  expect(payments[0].id).toBe(paymentHistory.attempts[0].id);
  expect(paymentHistory.nextCursor).toBe(paymentHistory.attempts.at(-1).id);

  await db.payment.create({ data: makeFailedAttempt(26) });
  const older = await customer.api.get(
    `/api/orders/${order.id}/payment-history`,
    {
      params: { before: paymentHistory.nextCursor },
    },
  );
  await expectStatus(older, 200);
  const secondPage = await older.json();
  expect(
    secondPage.attempts.map((row: { attempt: number | null }) => row.attempt),
  ).toEqual([5, 4, 3, 2, 1, null]);
  expect(secondPage.attempts.at(-1).id).toBe(legacy.id);
  expect(secondPage.nextCursor).toBeNull();

  const end = await customer.api.get(
    `/api/orders/${order.id}/payment-history`,
    {
      params: { before: legacy.id },
    },
  );
  await expectStatus(end, 200);
  expect(await end.json()).toEqual({ attempts: [], nextCursor: null });
});

test('serializes cancellation and success with consistent stock and voucher results', async ({
  account,
  product,
  db,
  guest,
  voucher,
}) => {
  const customer = await account('Racing buyer');
  const item = await product('Racing item');
  const discount = await voucher('RACEPAY');
  const { order, payment } = await checkout(
    customer.api,
    item.id,
    discount.code,
  );
  const [callback, cancel] = await Promise.all([
    send(guest, eventFor(payment)),
    customer.api.post(`/api/orders/${order.id}/cancel`, { data: {} }),
  ]);
  await expectStatus(callback, 200);
  const success = (await callback.json()).result === 'processed';
  await expectStatus(cancel, success ? 422 : 201);
  expect(await db.order.findUnique({ where: { id: order.id } })).toMatchObject({
    status: success ? 'PENDING' : 'CANCELED',
    paymentStatus: success ? 'SUCCEEDED' : 'CANCELED',
  });
  expect(
    await db.inventoryItem.findUnique({ where: { productId: item.id } }),
  ).toMatchObject({ stockQuantity: success ? 4 : 5 });
  const redemption = await db.voucherRedemption.findUniqueOrThrow({
    where: { orderId: order.id },
  });
  expect(Boolean(redemption.releasedAt)).toBe(!success);
});

test('expires abandoned orders and ignores a success after stock and voucher release', async ({
  account,
  app,
  db,
  guest,
  product,
  voucher,
}) => {
  const customer = await account('Expired buyer');
  const item = await product('Expired product');
  const discount = await voucher('EXPIREPAY', {
    usageLimit: 1,
    perUserLimit: 1,
  });
  const { order, payment } = await checkout(
    customer.api,
    item.id,
    discount.code,
  );
  await db.order.update({
    where: { id: order.id },
    data: { paymentDeadline: new Date(Date.now() - 1000) },
  });
  const service = app.get(PaymentService);
  await Promise.all([
    service.reconcileOrder(order.id),
    service.reconcileOrder(order.id),
  ]);
  expect(await (await send(guest, eventFor(payment))).json()).toEqual({
    result: 'ignored',
  });
  expect(await db.order.findUnique({ where: { id: order.id } })).toMatchObject({
    status: 'CANCELED',
    paymentStatus: 'EXPIRED',
  });
  expect(
    await db.payment.findUnique({ where: { id: payment.id } }),
  ).toMatchObject({ status: 'EXPIRED' });
  expect(
    await db.inventoryMovement.count({
      where: { productId: item.id, movementType: 'CANCELLATION' },
    }),
  ).toBe(1);
  expect(
    await db.voucherRedemption.findUnique({ where: { orderId: order.id } }),
  ).toMatchObject({ releasedAt: expect.any(Date) });
  await expectStatus(
    await customer.api.post('/api/payments/create', {
      data: { orderId: order.id },
    }),
    422,
  );
  await checkout(customer.api, item.id, discount.code);
});

test('recovers an undelivered committed outcome through the scheduler', async ({
  account,
  db,
  guest,
  product,
}) => {
  const customer = await account('Lost event buyer');
  const { order, payment } = await checkout(
    customer.api,
    (await product('Unconfirmed payment item')).id,
  );
  const decidedAt = new Date();
  await db.mockPaymentSession.update({
    where: { paymentId: payment.id },
    data: { outcome: 'SUCCEEDED', decidedAt },
  });
  await expect
    .poll(
      async () =>
        (await db.order.findUnique({ where: { id: order.id } }))?.paymentStatus,
      { timeout: 10_000 },
    )
    .toBe('SUCCEEDED');
  const replay = eventFor(payment, {
    id: `mock_event_${payment.id}`,
    occurredAt: decidedAt.toISOString(),
  });
  expect(await (await send(guest, replay)).json()).toEqual({
    result: 'duplicate',
  });
  expect(
    await db.paymentTransaction.count({ where: { paymentId: payment.id } }),
  ).toBe(1);
});

test('passes 50 repeatedly failing orders, releases reservations once across workers, and retries the failures', async ({
  account,
  app,
  db,
  product,
  voucher,
}) => {
  await app.get(PaymentReconciler).onModuleDestroy();
  const customer = await account('Reconciliation buyer');
  const item = await product('Reserved stock');
  const discount = await voucher('FAIRMOCK', {
    usageLimit: 1,
    perUserLimit: 1,
  });
  const { order, payment } = await checkout(
    customer.api,
    item.id,
    discount.code,
  );
  const oldDeadline = new Date(Date.now() - 60_000);
  const blocked = Array.from({ length: 50 }, (_, index) => ({
    id: randomUUID(),
    orderNumber: `BLOCKED-${index}`,
    userId: customer.id,
    subtotalAmount: 1,
    totalAmount: 1,
    recipientName: 'Test customer',
    recipientPhone: '0900000000',
    shippingAddress: 'Test address',
    paymentDeadline: oldDeadline,
  }));
  await db.order.createMany({ data: blocked });
  await db.payment.createMany({
    data: blocked.map(({ id }) => ({
      orderId: id,
      method: 'WALLET',
      provider: 'MOCK',
      attempt: 1,
      externalPaymentId: `mock_${id}`,
      expiresAt: oldDeadline,
      amount: 1,
    })),
  });
  await db.order.update({
    where: { id: order.id },
    data: { paymentDeadline: new Date(Date.now() - 1000) },
  });

  const service = app.get(PaymentService);
  const first = new PaymentReconciler(db, service);
  const second = new PaymentReconciler(db, service);
  await db.$executeRaw`ALTER TABLE orders ADD CONSTRAINT test_block_expiration CHECK (status <> 'canceled' OR order_number NOT LIKE 'BLOCKED-%') NOT VALID`;
  try {
    await Promise.all([first.reconcileBatch(), second.reconcileBatch()]);
    expect(
      await db.order.findUnique({ where: { id: order.id } }),
    ).toMatchObject({
      paymentStatus: 'PENDING',
    });
    await Promise.all([first.reconcileBatch(), second.reconcileBatch()]);
    expect(
      await db.order.findUnique({ where: { id: order.id } }),
    ).toMatchObject({
      status: 'CANCELED',
      paymentStatus: 'EXPIRED',
    });
    expect(
      await db.payment.findUnique({ where: { id: payment.id } }),
    ).toMatchObject({
      status: 'EXPIRED',
    });
    expect(
      await db.inventoryMovement.count({
        where: { referenceId: order.id, movementType: 'CANCELLATION' },
      }),
    ).toBe(1);
    expect(
      await db.inventoryItem.findUnique({ where: { productId: item.id } }),
    ).toMatchObject({
      stockQuantity: 5,
    });
    expect(
      await db.voucherRedemption.findUnique({ where: { orderId: order.id } }),
    ).toMatchObject({
      releasedAt: expect.any(Date),
    });
    expect(
      await db.orderStatusHistory.count({ where: { orderId: order.id } }),
    ).toBe(1);

    await first.reconcileBatch();
    expect(
      await db.order.count({
        where: { orderNumber: { startsWith: 'BLOCKED-' }, status: 'PENDING' },
      }),
    ).toBe(50);
  } finally {
    await db.$executeRaw`ALTER TABLE orders DROP CONSTRAINT test_block_expiration`;
  }
  await first.reconcileBatch();
  await first.reconcileBatch();
  expect(
    await db.order.count({
      where: {
        orderNumber: { startsWith: 'BLOCKED-' },
        paymentStatus: 'EXPIRED',
      },
    }),
  ).toBe(50);
  await checkout(customer.api, item.id, discount.code);
});

test('rolls back the webhook receipt and payment status if charge recording fails', async ({
  account,
  db,
  guest,
  product,
}) => {
  const customer = await account('Rollback buyer');
  const { order, payment } = await checkout(
    customer.api,
    (await product('Rollback item')).id,
  );
  const event = eventFor(payment);
  await db.$executeRaw`ALTER TABLE payment_transactions ADD CONSTRAINT test_reject_charge CHECK (amount < 0) NOT VALID`;
  try {
    await expectStatus(await send(guest, event), 500);
    expect(
      await db.paymentWebhookEvent.count({ where: { paymentId: payment.id } }),
    ).toBe(0);
    expect(
      await db.paymentStatusHistory.count({ where: { paymentId: payment.id } }),
    ).toBe(1);
    expect(
      await db.payment.findUnique({ where: { id: payment.id } }),
    ).toMatchObject({ status: 'PENDING' });
    expect(
      await db.order.findUnique({ where: { id: order.id } }),
    ).toMatchObject({ paymentStatus: 'PENDING' });
  } finally {
    await db.$executeRaw`ALTER TABLE payment_transactions DROP CONSTRAINT test_reject_charge`;
  }
  expect(await (await send(guest, event)).json()).toEqual({
    result: 'processed',
  });
});

test('serializes provider success and timeout on the same payment', async ({
  account,
  db,
  guest,
  product,
}) => {
  const customer = await account('Timeout race buyer');
  const item = await product('Timeout race item');
  const { order, payment } = await checkout(customer.api, item.id);
  const [success, timeout] = await Promise.all([
    send(guest, eventFor(payment)),
    send(guest, eventFor(payment, { outcome: 'EXPIRED' })),
  ]);
  await expectStatus(success, 200);
  await expectStatus(timeout, 200);
  const paid = (await success.json()).result === 'processed';
  expect(await timeout.json()).toEqual({
    result: paid ? 'ignored' : 'processed',
  });
  expect(await db.order.findUnique({ where: { id: order.id } })).toMatchObject({
    status: paid ? 'PENDING' : 'CANCELED',
    paymentStatus: paid ? 'SUCCEEDED' : 'EXPIRED',
  });
  expect(
    await db.payment.findUnique({ where: { id: payment.id } }),
  ).toMatchObject({
    status: paid ? 'SUCCEEDED' : 'EXPIRED',
  });
  expect(
    await db.inventoryMovement.count({
      where: { productId: item.id, movementType: 'CANCELLATION' },
    }),
  ).toBe(paid ? 0 : 1);
  expect(
    await db.paymentTransaction.count({
      where: { paymentId: payment.id },
    }),
  ).toBe(paid ? 1 : 0);
});
