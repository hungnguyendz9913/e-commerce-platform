/* eslint-disable @nx/enforce-module-boundaries */
import type { INestApplication } from '@nestjs/common';
import type { APIRequestContext } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { PaymentController } from '../../../api/src/app/payments/payment.controller';
import { PaymentService } from '../../../api/src/app/payments/payment.service';
import { MockPaymentProvider } from '../../../api/src/app/payments/mock-payment.provider';
import { JwtAuthGuard } from '../../../api/src/app/auth/guards/jwt-auth.guard';
import {
  closeApiTestResources,
  createApiContext,
  createApiTestApp,
  createTokenAuthGuard,
  createMockFunction,
  customerHeaders,
  adminHeaders,
} from '../support/api-test-app';
const id = 'cd8b753f-f0a4-4bd7-bd5f-31ee30ab8947';
let app: INestApplication;
let api: APIRequestContext;
const payments = {
  create: createMockFunction(),
  getStatus: createMockFunction(),
  simulate: createMockFunction(),
  webhook: createMockFunction(),
};
test.beforeAll(async () => {
  app = await createApiTestApp({
    controllers: [PaymentController],
    providers: [
      { provide: PaymentService, useValue: payments },
      { provide: MockPaymentProvider, useValue: { enabled: true } },
    ],
    overrideGuards: [{ guard: JwtAuthGuard, value: createTokenAuthGuard() }],
  });
  api = await createApiContext(app);
});
test.beforeEach(() =>
  Object.values(payments).forEach((value) => value.reset()),
);
test.afterAll(async () => closeApiTestResources(app, api));
test('advertises only simulator availability publicly', async () => {
  const response = await api.get('/api/payments/methods');
  expect(response.status()).toBe(200);
  expect(await response.json()).toEqual({ mockEnabled: true });
});
for (const [label, headers, status] of [
  ['guest', {}, 401],
  ['admin', adminHeaders, 403],
] as const) {
  test(`denies ${label} on all customer payment actions`, async () => {
    for (const response of [
      await api.get(`/api/payments/${id}/status`, { headers }),
      await api.post('/api/payments/create', {
        headers,
        data: { orderId: id },
      }),
      await api.post(`/api/payments/mock/${id}/outcome`, {
        headers,
        data: { outcome: 'SUCCEEDED' },
      }),
    ]) {
      expect(response.status()).toBe(status);
      expect(await response.json()).toMatchObject({
        statusCode: status,
        message: expect.any(String),
      });
    }
    expect(payments.create.calls).toHaveLength(0);
    expect(payments.getStatus.calls).toHaveLength(0);
    expect(payments.simulate.calls).toHaveLength(0);
  });
}
for (const body of [
  {},
  { orderId: 1 },
  { orderId: id, retryOf: 'x' },
  { orderId: id, amount: 1 },
  { orderId: id, userId: id },
]) {
  test(`rejects invalid create DTO ${JSON.stringify(body)}`, async () => {
    const response = await api.post('/api/payments/create', {
      headers: customerHeaders,
      data: body,
    });
    expect(response.status()).toBe(400);
    expect(await response.json()).toMatchObject({
      statusCode: 400,
      message: expect.any(Array),
    });
    expect(payments.create.calls).toHaveLength(0);
  });
}
test('forwards only authenticated ownership and validated retry context', async () => {
  payments.create.mockResolvedValue({
    payment: { id, status: 'PENDING' },
    paymentUrl: `/payment/mock/${id}`,
  });
  const response = await api.post('/api/payments/create', {
    headers: customerHeaders,
    data: { orderId: id, retryOf: id },
  });
  expect(response.status()).toBe(201);
  expect(await response.json()).toEqual({
    payment: { id, status: 'PENDING' },
    paymentUrl: `/payment/mock/${id}`,
  });
  expect(payments.create.calls).toEqual([['customer-id', id, id]]);
});
for (const outcome of ['REFUNDED', null, 1, 'success']) {
  test(`rejects unsupported outcome ${outcome}`, async () => {
    const response = await api.post(`/api/payments/mock/${id}/outcome`, {
      headers: customerHeaders,
      data: { outcome },
    });
    expect(response.status()).toBe(400);
    expect(payments.simulate.calls).toHaveLength(0);
  });
}
test('rejects malformed payment IDs and unknown webhook providers', async () => {
  expect(
    (
      await api.get('/api/payments/not-a-uuid/status', {
        headers: customerHeaders,
      })
    ).status(),
  ).toBe(400);
  expect(
    (await api.post('/api/payments/webhook/unknown', { data: {} })).status(),
  ).toBe(404);
  expect(payments.webhook.calls).toHaveLength(0);
});
