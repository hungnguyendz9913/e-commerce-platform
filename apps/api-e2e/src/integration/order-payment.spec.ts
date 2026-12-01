import {
  addToCart,
  checkoutPayload,
  expect,
  expectStatus,
  test,
} from './support/fixtures';

test.describe('Order lifecycle and supported payment behavior', () => {
  test('customer cancellation restores inventory and records actor, status change, and reason', async ({
    account,
    db,
    product,
  }) => {
    const customer = await account('Cancel Customer');
    const lamp = await product('Bedside Lamp', { stock: 4 });
    await addToCart(customer.api, lamp.id, 2);
    const checkout = await customer.api.post('/api/checkout', {
      data: checkoutPayload,
    });
    await expectStatus(checkout, 201);
    const { order } = await checkout.json();

    const detail = await customer.api.get(`/api/orders/${order.id}`);
    await expectStatus(detail, 200);
    expect(await detail.json()).toMatchObject({
      id: order.id,
      status: 'PENDING',
      paymentStatus: 'PENDING',
      payments: [],
      paymentHistory: { attempts: [], nextCursor: null },
    });

    const response = await customer.api.post(`/api/orders/${order.id}/cancel`, {
      data: { reason: 'Changed my mind' },
    });
    await expectStatus(response, 201);
    expect(await response.json()).toMatchObject({
      id: order.id,
      status: 'CANCELED',
    });
    expect(
      await db.orderStatusHistory.findMany({ where: { orderId: order.id } }),
    ).toEqual([
      expect.objectContaining({
        fromStatus: 'PENDING',
        toStatus: 'CANCELED',
        changedByUserId: customer.id,
        note: 'Changed my mind',
      }),
    ]);
    expect(
      await db.inventoryItem.findUnique({ where: { productId: lamp.id } }),
    ).toMatchObject({ stockQuantity: 4 });
    expect(
      await db.inventoryMovement.findMany({
        where: { referenceId: order.id, movementType: 'CANCELLATION' },
      }),
    ).toEqual([
      expect.objectContaining({
        quantity: 2,
        beforeQuantity: 2,
        afterQuantity: 4,
      }),
    ]);
  });

  test('administrator can fulfill an order through allowed statuses while invalid transitions and cancellation are rejected', async ({
    account,
    db,
    product,
  }) => {
    const customer = await account('Fulfillment Customer');
    const admin = await account('Fulfillment Admin', 'admin');
    const kettle = await product('Travel Kettle', { stock: 3 });
    await addToCart(customer.api, kettle.id);
    const checkout = await customer.api.post('/api/checkout', {
      data: checkoutPayload,
    });
    await expectStatus(checkout, 201);
    const { order } = await checkout.json();

    const path = `/api/admin/orders/${order.id}/status`;
    await expectStatus(
      await admin.api.patch(path, { data: { status: 'DELIVERED' } }),
      400,
    );
    for (const status of ['PROCESSING', 'SHIPPED', 'DELIVERED']) {
      const update = await admin.api.patch(path, {
        data: { status, note: 'Warehouse update' },
      });
      await expectStatus(update, 200);
      expect(await update.json()).toMatchObject({ id: order.id, status });
    }
    await expectStatus(
      await admin.api.patch(path, { data: { status: 'PENDING' } }),
      400,
    );
    await expectStatus(
      await customer.api.post(`/api/orders/${order.id}/cancel`, { data: {} }),
      422,
    );

    const adminList = await admin.api.get('/api/admin/orders', {
      params: { status: 'DELIVERED' },
    });
    await expectStatus(adminList, 200);
    expect(await adminList.json()).toMatchObject({
      data: [
        { id: order.id, status: 'DELIVERED', customer: { id: customer.id } },
      ],
    });
    const detail = await admin.api.get(`/api/admin/orders/${order.id}`);
    await expectStatus(detail, 200);
    expect(await detail.json()).toMatchObject({
      id: order.id,
      status: 'DELIVERED',
      items: [{ productId: kettle.id }],
    });
    const history = await db.orderStatusHistory.findMany({
      where: { orderId: order.id },
    });
    expect(history).toHaveLength(3);
    expect(history).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          fromStatus: 'PENDING',
          toStatus: 'PROCESSING',
          changedByUserId: admin.id,
        }),
        expect.objectContaining({
          fromStatus: 'PROCESSING',
          toStatus: 'SHIPPED',
          changedByUserId: admin.id,
        }),
        expect.objectContaining({
          fromStatus: 'SHIPPED',
          toStatus: 'DELIVERED',
          changedByUserId: admin.id,
        }),
      ]),
    );
    expect(
      await db.inventoryItem.findUnique({ where: { productId: kettle.id } }),
    ).toMatchObject({ stockQuantity: 2 });
  });

  for (const paymentProvider of ['MOCK', 'MOMO', 'VNPAY'] as const) {
    test(`creates a pending ${paymentProvider} demo payment for the persisted order total`, async ({
      account,
      db,
      product,
    }) => {
      const { api } = await account('Wallet Customer');
      const speaker = await product('Portable Speaker', { price: 95_000 });
      await addToCart(api, speaker.id, 2);
      const checkout = await api.post('/api/checkout', {
        data: { ...checkoutPayload, paymentProvider },
      });
      await expectStatus(checkout, 201);
      const { order, payment, paymentUrl } = await checkout.json();
      expect(order).toMatchObject({
        status: 'PENDING',
        paymentStatus: 'PENDING',
        totalAmount: '220000',
      });
      expect(payment).toMatchObject({
        orderId: order.id,
        provider: 'MOCK',
        method: 'WALLET',
        status: 'PENDING',
        amount: '220000',
        currency: 'VND',
      });
      expect(paymentUrl).toBe(`/payment/mock/${payment.id}`);
      expect(payment).toMatchObject({
        attempt: 1,
        externalPaymentId: expect.stringMatching(/^mock_/),
      });
      expect(
        await db.mockPaymentSession.findUnique({
          where: { paymentId: payment.id },
        }),
      ).toMatchObject({ outcome: null });
      const persisted = await db.payment.findMany({
        where: { orderId: order.id },
      });
      expect(persisted).toHaveLength(1);
      expect(persisted[0]).toMatchObject({
        id: payment.id,
        provider: 'MOCK',
        status: 'PENDING',
      });
      expect(persisted[0].amount.toNumber()).toBe(220_000);
      expect(
        await db.paymentTransaction.count({ where: { paymentId: payment.id } }),
      ).toBe(0);
    });
  }
});
