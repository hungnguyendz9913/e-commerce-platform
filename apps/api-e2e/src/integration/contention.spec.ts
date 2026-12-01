import {
  TransactionService,
  type TransactionClient,
} from '@e-commerce-platform/database';
import type { APIResponse } from '@playwright/test';
import {
  checkoutPayload,
  expect,
  expectStatus,
  test,
} from './support/fixtures';
import {
  addCartItem,
  failCheckoutWrite,
  releaseAfterContention,
} from './integrity-transactions';

async function expectOneSuccessfulRequest(
  responses: APIResponse[],
  rejectionMessage: string,
) {
  const [success, rejected] = [...responses].sort(
    (left, right) => left.status() - right.status(),
  );
  expect(responses).toHaveLength(2);
  await expectStatus(success, 201);
  await expectStatus(rejected, 422);
  expect(await rejected.json()).toMatchObject({
    code: 'BUSINESS_RULE_VIOLATION',
    message: expect.stringContaining(rejectionMessage),
  });
}

function transactionSignal() {
  let signal!: () => void;
  const reached = new Promise<void>((resolve) => {
    signal = resolve;
  });
  return { reached, signal };
}

test.describe('Commerce transactions with overlapping PostgreSQL writes', () => {
  test('only one customer can buy the last unit', async ({
    account,
    db,
    product,
  }) => {
    const first = await account('last-unit-first');
    const second = await account('last-unit-second');
    const item = await product('last-unit', { stock: 1, price: 40_000 });
    await addCartItem(first.api, item.id);
    await addCartItem(second.api, item.id);

    const responses = await releaseAfterContention(
      db,
      (tx) => tx.$queryRaw`
        SELECT id FROM public.inventory_items
        WHERE product_id = ${item.id}::uuid FOR NO KEY UPDATE
      `,
      () =>
        [first, second].map(({ api }) =>
          api.post('/api/checkout', { data: checkoutPayload }),
        ),
    );
    await expectOneSuccessfulRequest(responses, 'Insufficient stock');

    const orders = await db.order.findMany({ include: { items: true } });
    expect(orders).toHaveLength(1);
    const [order] = orders;
    expect(Number(order.totalAmount)).toBe(70_000);
    expect(order.items).toHaveLength(1);
    expect(order.items[0]).toMatchObject({
      productId: item.id,
      productNameSnapshot: item.name,
      skuSnapshot: item.sku,
      quantity: 1,
    });
    expect(Number(order.items[0].unitPriceSnapshot)).toBe(40_000);
    expect(
      await db.inventoryItem.findUniqueOrThrow({
        where: { productId: item.id },
      }),
    ).toMatchObject({ stockQuantity: 0, version: 1 });
    expect(
      await db.inventoryMovement.findMany({ where: { productId: item.id } }),
    ).toMatchObject([
      {
        movementType: 'SALE',
        quantity: 1,
        referenceId: order.id,
        beforeQuantity: 1,
        afterQuantity: 0,
      },
    ]);
    expect(
      await db.cart.findMany({
        orderBy: { status: 'asc' },
        select: { status: true },
      }),
    ).toEqual([{ status: 'ACTIVE' }, { status: 'CHECKED_OUT' }]);
  });

  test('concurrent submissions of one cart create one order and deduct stock once', async ({
    account,
    db,
    product,
  }) => {
    const customer = await account('duplicate-checkout');
    const item = await product('duplicate-checkout-product', { stock: 4 });
    await addCartItem(customer.api, item.id, 2);
    const { id: cartId } = await db.cart.findFirstOrThrow({
      where: { userId: customer.id, status: 'ACTIVE' },
    });

    const responses = await releaseAfterContention(
      db,
      (tx) => tx.$queryRaw`
        SELECT id FROM public.carts WHERE id = ${cartId}::uuid FOR NO KEY UPDATE
      `,
      () => [
        customer.api.post('/api/checkout', { data: checkoutPayload }),
        customer.api.post('/api/checkout', { data: checkoutPayload }),
      ],
    );
    await expectOneSuccessfulRequest(responses, 'Cart is empty');
    expect(
      await db.cart.findMany({ where: { userId: customer.id } }),
    ).toMatchObject([{ id: cartId, status: 'CHECKED_OUT' }]);
    expect(
      await db.order.findMany({
        where: { userId: customer.id },
        include: { items: true },
      }),
    ).toMatchObject([{ items: [{ productId: item.id, quantity: 2 }] }]);
    expect(
      await db.inventoryItem.findUniqueOrThrow({
        where: { productId: item.id },
      }),
    ).toMatchObject({ stockQuantity: 2, version: 1 });
    expect(
      await db.inventoryMovement.findMany({ where: { productId: item.id } }),
    ).toMatchObject([
      {
        movementType: 'SALE',
        quantity: 2,
        beforeQuantity: 4,
        afterQuantity: 2,
      },
    ]);
  });

  test('honors the final voucher redemption across separate carts and stock rows', async ({
    account,
    db,
    product,
    voucher,
  }) => {
    const first = await account('voucher-limit-first');
    const second = await account('voucher-limit-second');
    const firstProduct = await product('voucher-limit-product-first', {
      stock: 2,
      price: 60_000,
    });
    const secondProduct = await product('voucher-limit-product-second', {
      stock: 2,
      price: 60_000,
    });
    const limited = await voucher('LAST-VOUCHER', {
      discountValue: 5_000,
      usageLimit: 1,
    });
    await addCartItem(first.api, firstProduct.id);
    await addCartItem(second.api, secondProduct.id);

    // Both transactions check the voucher count before the order FK can lock it.
    const responses = await releaseAfterContention(
      db,
      (tx) => tx.$queryRaw`
        SELECT id FROM public.vouchers WHERE id = ${limited.id}::uuid FOR UPDATE
      `,
      () =>
        [first, second].map(({ api }) =>
          api.post('/api/checkout', {
            data: { ...checkoutPayload, voucherCode: limited.code },
          }),
        ),
    );
    await expectOneSuccessfulRequest(
      responses,
      'Voucher usage limit has been reached.',
    );

    const orders = await db.order.findMany({
      include: { items: true, voucherRedemption: true },
    });
    expect(orders).toHaveLength(1);
    const [order] = orders;
    expect(Number(order.discountAmount)).toBe(5_000);
    expect(Number(order.totalAmount)).toBe(85_000);
    expect(order.items).toHaveLength(1);
    expect(order.voucherRedemption).toMatchObject({
      voucherId: limited.id,
      userId: order.userId,
    });
    expect(
      await db.voucherRedemption.count({ where: { voucherId: limited.id } }),
    ).toBe(1);
    expect(
      await db.inventoryMovement.count({ where: { movementType: 'SALE' } }),
    ).toBe(1);
    expect(
      (await db.inventoryItem.findMany())
        .map((row) => row.stockQuantity)
        .sort(),
    ).toEqual([1, 2]);
  });

  for (const fault of ['order-commit', 'voucher-redemption'] as const) {
    test(`rolls back the whole checkout when the ${fault} write fails after stock deduction`, async ({
      account,
      db,
      product,
      voucher,
    }) => {
      const customer = await account('fault-customer');
      const item = await product('fault-product', { stock: 3 });
      const discount = await voucher('FAULT-VOUCHER', { usageLimit: 1 });
      await addCartItem(customer.api, item.id, 2);
      const cart = await db.cart.findFirstOrThrow({
        where: { userId: customer.id },
        include: { items: true },
      });
      const before = await db.inventoryItem.findUniqueOrThrow({
        where: { productId: item.id },
      });
      const data = {
        ...checkoutPayload,
        paymentProvider: 'MOMO',
        voucherCode: discount.code,
      };

      await failCheckoutWrite(db, fault, async () => {
        await expectStatus(
          await customer.api.post('/api/checkout', { data }),
          500,
        );
      });

      expect(await db.order.count()).toBe(0);
      expect(await db.orderItem.count()).toBe(0);
      expect(await db.voucherRedemption.count()).toBe(0);
      expect(await db.payment.count()).toBe(0);
      expect(await db.inventoryMovement.count()).toBe(0);
      expect(
        await db.inventoryItem.findUniqueOrThrow({
          where: { productId: item.id },
        }),
      ).toEqual(before);
      expect(
        await db.cart.findUniqueOrThrow({
          where: { id: cart.id },
          include: { items: true },
        }),
      ).toEqual(cart);

      // The original cart and redemption remain usable after the fault is removed.
      await expectStatus(
        await customer.api.post('/api/checkout', { data }),
        201,
      );
      expect(await db.order.count()).toBe(1);
      expect(await db.voucherRedemption.count()).toBe(1);
      expect(
        await db.payment.count({
          where: { provider: 'MOCK', status: 'PENDING' },
        }),
      ).toBe(1);
    });
  }

  test('retries an actual serialization conflict and reads the newly committed stock', async ({
    app,
    db,
    product,
  }) => {
    const item = await product('serializable-retry', { stock: 5 });
    const transactions = app.get(TransactionService);
    const observedStock: number[] = [];

    const [finalStock] = await releaseAfterContention(
      db,
      (tx) =>
        tx.inventoryItem.update({
          where: { productId: item.id },
          data: { stockQuantity: 4, version: { increment: 1 } },
        }),
      () => [
        transactions.runSerializable(async (tx) => {
          const current = await tx.inventoryItem.findUniqueOrThrow({
            where: { productId: item.id },
          });
          observedStock.push(current.stockQuantity);
          return tx.inventoryItem.update({
            where: { productId: item.id },
            data: {
              stockQuantity: { decrement: 1 },
              version: { increment: 1 },
            },
          });
        }),
      ],
    );

    expect(observedStock).toEqual([5, 4]);
    expect(finalStock).toMatchObject({ stockQuantity: 3, version: 2 });
    expect(
      await db.inventoryItem.findUniqueOrThrow({
        where: { productId: item.id },
      }),
    ).toMatchObject({ stockQuantity: 3, version: 2 });
  });

  test('retries a write conflict reported by PostgreSQL at commit', async ({
    app,
    db,
    product,
  }) => {
    const firstItem = await product('commit-retry-first', { stock: 1 });
    const secondItem = await product('commit-retry-second', { stock: 1 });
    const where = { productId: { in: [firstItem.id, secondItem.id] } };
    const transactions = app.get(TransactionService);
    const firstWrite = transactionSignal();
    const secondWrite = transactionSignal();
    const secondTransactionStock: number[] = [];

    const availableStock = async (tx: TransactionClient) => {
      const rows = await tx.inventoryItem.findMany({
        where,
        select: { stockQuantity: true },
      });
      return rows.reduce((total, row) => total + row.stockQuantity, 0);
    };
    const removeUnit = (tx: TransactionClient, productId: string) =>
      tx.inventoryItem.update({
        where: { productId },
        data: { stockQuantity: 0, version: { increment: 1 } },
      });

    // Each transaction reads both rows and writes a different row before either
    // commits. PostgreSQL can only preserve the shared stock rule by aborting
    // one commit. The retry must see the remaining stock and leave it intact.
    const first = transactions.runSerializable(async (tx) => {
      expect(await availableStock(tx)).toBe(2);
      await removeUnit(tx, firstItem.id);
      firstWrite.signal();
      await secondWrite.reached;
    });
    const second = transactions.runSerializable(async (tx) => {
      await firstWrite.reached;
      const stock = await availableStock(tx);
      secondTransactionStock.push(stock);
      if (stock > 1) {
        await removeUnit(tx, secondItem.id);
        secondWrite.signal();
        await first;
      }
    });

    try {
      await Promise.all([first, second]);
    } finally {
      firstWrite.signal();
      secondWrite.signal();
      await Promise.allSettled([first, second]);
    }

    expect(secondTransactionStock).toEqual([2, 1]);
    expect(
      await db.inventoryItem.findUniqueOrThrow({
        where: { productId: firstItem.id },
      }),
    ).toMatchObject({ stockQuantity: 0, version: 1 });
    expect(
      await db.inventoryItem.findUniqueOrThrow({
        where: { productId: secondItem.id },
      }),
    ).toMatchObject({ stockQuantity: 1, version: 0 });
  });

  test('rejects checkout when an overlapping inventory change removes the remaining stock', async ({
    account,
    db,
    product,
  }) => {
    const customer = await account('inventory-change');
    const item = await product('inventory-change-product', { stock: 1 });
    await addCartItem(customer.api, item.id);

    const [response] = await releaseAfterContention(
      db,
      (tx) =>
        tx.inventoryItem.update({
          where: { productId: item.id },
          data: { stockQuantity: 0, version: { increment: 1 } },
        }),
      () => [customer.api.post('/api/checkout', { data: checkoutPayload })],
    );

    await expectStatus(response, 422);
    expect(await response.json()).toMatchObject({
      code: 'BUSINESS_RULE_VIOLATION',
      message: expect.stringContaining('Insufficient stock'),
    });
    expect(
      await db.inventoryItem.findUniqueOrThrow({
        where: { productId: item.id },
      }),
    ).toMatchObject({ stockQuantity: 0, version: 1 });
    expect(await db.order.count()).toBe(0);
    expect(
      await db.inventoryMovement.count({ where: { movementType: 'SALE' } }),
    ).toBe(0);
    expect(
      await db.cart.findFirstOrThrow({
        where: { userId: customer.id },
        include: { items: true },
      }),
    ).toMatchObject({
      status: 'ACTIVE',
      items: [{ productId: item.id, quantity: 1 }],
    });
  });

  test('concurrent cancellation records one transition and restores stock once', async ({
    account,
    db,
    product,
  }) => {
    const customer = await account('duplicate-cancellation');
    const item = await product('cancelled-product', { stock: 4 });
    await addCartItem(customer.api, item.id, 2);
    const orderResponse = await customer.api.post('/api/checkout', {
      data: checkoutPayload,
    });
    await expectStatus(orderResponse, 201);
    const { id: orderId } = await db.order.findFirstOrThrow({
      where: { userId: customer.id },
    });
    const cancel = () =>
      customer.api.post(`/api/orders/${orderId}/cancel`, { data: {} });

    const responses = await releaseAfterContention(
      db,
      (tx) => tx.$queryRaw`
        SELECT id FROM public.orders WHERE id = ${orderId}::uuid FOR NO KEY UPDATE
      `,
      () => [cancel(), cancel()],
    );
    await expectOneSuccessfulRequest(responses, 'Order cannot be canceled');
    expect(
      await db.order.findUniqueOrThrow({
        where: { id: orderId },
        include: { statusHistories: true },
      }),
    ).toMatchObject({
      status: 'CANCELED',
      statusHistories: [
        {
          fromStatus: 'PENDING',
          toStatus: 'CANCELED',
          changedByUserId: customer.id,
        },
      ],
    });
    expect(
      await db.inventoryItem.findUniqueOrThrow({
        where: { productId: item.id },
      }),
    ).toMatchObject({ stockQuantity: 4, version: 2 });
    expect(
      await db.inventoryMovement.findMany({
        where: { referenceId: orderId, movementType: 'CANCELLATION' },
      }),
    ).toMatchObject([{ quantity: 2, beforeQuantity: 2, afterQuantity: 4 }]);
  });
});
