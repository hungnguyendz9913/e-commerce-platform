import {
  addToCart,
  checkoutPayload,
  expect,
  expectStatus,
  test,
} from './support/fixtures';

test.describe('Customer cart and checkout persistence', () => {
  test('adds and merges items, updates quantity, removes an item, then clears the cart', async ({
    account,
    db,
    product,
  }) => {
    const { api, id: userId } = await account('Cart Customer');
    const camera = await product('Pocket Camera');
    const battery = await product('Camera Battery');
    const item = await addToCart(api, camera.id, 2);
    expect(item).toMatchObject({ quantity: 2, unitPriceSnapshot: '100000' });
    expect(await addToCart(api, camera.id)).toMatchObject({
      id: item.id,
      cartId: item.cartId,
      quantity: 3,
    });
    const extra = await addToCart(api, battery.id);

    const changed = await api.patch(`/api/cart/items/${item.id}`, {
      data: { quantity: 4 },
    });
    await expectStatus(changed, 200);
    expect(await changed.json()).toMatchObject({ id: item.id, quantity: 4 });
    await expectStatus(await api.delete(`/api/cart/items/${extra.id}`), 200);
    const cart = await api.get('/api/cart');
    await expectStatus(cart, 200);
    expect(await cart.json()).toMatchObject({
      id: item.cartId,
      items: [{ id: item.id, productId: camera.id, quantity: 4 }],
    });
    await expectStatus(await api.delete('/api/cart'), 200);
    const emptied = await api.get('/api/cart');
    await expectStatus(emptied, 200);
    expect(await emptied.json()).toEqual({ id: item.cartId, items: [] });
    expect(
      await db.cart.findUnique({
        where: { id: item.cartId },
        include: { items: true },
      }),
    ).toMatchObject({ userId, status: 'ACTIVE', items: [] });
  });

  test('rejects invalid quantities and new or existing requests above available stock', async ({
    account,
    db,
    product,
  }) => {
    const { api } = await account('Quantity Customer');
    const mixer = await product('Kitchen Mixer', { stock: 3 });
    const soldOut = await product('Unavailable Mixer', { stock: 0 });
    for (const quantity of [0, -1, 1.5]) {
      await expectStatus(
        await api.post('/api/cart/items', {
          data: { productId: mixer.id, quantity },
        }),
        400,
      );
    }
    await expectStatus(
      await api.post('/api/cart/items', {
        data: { productId: mixer.id, quantity: 4 },
      }),
      422,
    );
    await expectStatus(
      await api.post('/api/cart/items', {
        data: { productId: soldOut.id, quantity: 1 },
      }),
      422,
    );

    const item = await addToCart(api, mixer.id, 2);
    await expectStatus(
      await api.post('/api/cart/items', {
        data: { productId: mixer.id, quantity: 2 },
      }),
      422,
    );
    await expectStatus(
      await api.patch(`/api/cart/items/${item.id}`, { data: { quantity: 4 } }),
      422,
    );
    await expectStatus(
      await api.patch(`/api/cart/items/${item.id}`, { data: { quantity: 0 } }),
      400,
    );
    expect(await db.cartItem.findMany()).toEqual([
      expect.objectContaining({
        id: item.id,
        productId: mixer.id,
        quantity: 2,
      }),
    ]);
    expect(
      await db.inventoryItem.findUnique({ where: { productId: mixer.id } }),
    ).toMatchObject({ stockQuantity: 3 });
  });

  test('uses the current price and a valid voucher for COD, with immutable order-item snapshots', async ({
    account,
    db,
    product,
    voucher,
  }) => {
    const customer = await account('Pricing Customer');
    const original = await product('Original Keyboard', {
      stock: 5,
      price: 75_000,
    });
    const item = await addToCart(customer.api, original.id, 2);
    expect(item.unitPriceSnapshot).toBe('75000');

    await db.product.update({
      where: { id: original.id },
      data: { name: 'Updated Keyboard', sku: 'KEYBOARD-NEW', price: 90_000 },
    });
    const discount = await voucher('CART10', {
      discountType: 'PERCENT',
      discountValue: 10,
      minimumOrderAmount: 150_000,
    });
    const data = { ...checkoutPayload, voucherCode: 'cart10' };
    const expectedTotals = {
      subtotal: 180_000,
      discount: 18_000,
      shippingFee: 30_000,
      total: 192_000,
    };
    const applied = await customer.api.post('/api/checkout/voucher', {
      data: { voucherCode: data.voucherCode },
    });
    await expectStatus(applied, 201);
    expect(await applied.json()).toEqual({
      ...expectedTotals,
      voucherCode: discount.code,
    });
    const preview = await customer.api.post('/api/checkout/validate', { data });
    await expectStatus(preview, 201);
    expect(await preview.json()).toMatchObject(expectedTotals);
    expect(await db.voucherRedemption.count()).toBe(0);

    const checkout = await customer.api.post('/api/checkout', { data });
    await expectStatus(checkout, 201);
    const { order, payment } = await checkout.json();
    expect(payment).toBeUndefined();
    expect(order).toMatchObject({
      status: 'PENDING',
      paymentStatus: 'PENDING',
      subtotalAmount: '180000',
      discountAmount: '18000',
      shippingFee: '30000',
      totalAmount: '192000',
      ...checkoutPayload.deliveryInfo,
    });
    expect(
      await db.cart.findUnique({ where: { id: item.cartId } }),
    ).toMatchObject({ status: 'CHECKED_OUT' });
    const redeemed = await db.voucherRedemption.findUniqueOrThrow({
      where: { orderId: order.id },
    });
    expect(redeemed).toMatchObject({
      userId: customer.id,
      voucherId: discount.id,
    });
    expect(redeemed.discountAmount.toNumber()).toBe(18_000);
    expect(
      await db.inventoryItem.findUnique({ where: { productId: original.id } }),
    ).toMatchObject({ stockQuantity: 3 });
    expect(
      await db.inventoryMovement.findMany({ where: { referenceId: order.id } }),
    ).toEqual([
      expect.objectContaining({
        movementType: 'SALE',
        quantity: 2,
        beforeQuantity: 5,
        afterQuantity: 3,
      }),
    ]);
    expect(await db.payment.count({ where: { orderId: order.id } })).toBe(0);

    await db.product.update({
      where: { id: original.id },
      data: { name: 'Later Keyboard', sku: 'KEYBOARD-LATER', price: 99_000 },
    });
    const list = await customer.api.get('/api/orders');
    await expectStatus(list, 200);
    expect(await list.json()).toMatchObject({
      data: [{ id: order.id, totalAmount: '192000' }],
      meta: { total: 1 },
    });
    const detail = await customer.api.get(`/api/orders/${order.id}`);
    await expectStatus(detail, 200);
    expect(await detail.json()).toMatchObject({
      id: order.id,
      totalAmount: '192000',
      shippingAddress: checkoutPayload.deliveryInfo.shippingAddress,
      items: [
        {
          productId: original.id,
          productNameSnapshot: 'Updated Keyboard',
          skuSnapshot: 'KEYBOARD-NEW',
          unitPriceSnapshot: '90000',
          quantity: 2,
          totalPrice: '180000',
        },
      ],
    });
  });

  test('rejects checkout with missing delivery information, invalid delivery fields, or an empty cart', async ({
    account,
    db,
    product,
  }) => {
    const { api } = await account('Delivery Customer');
    await expectStatus(
      await api.post('/api/checkout', { data: checkoutPayload }),
      422,
    );
    const book = await product('Field Guide');
    const item = await addToCart(api, book.id);
    for (const data of [
      { paymentProvider: 'COD' },
      { ...checkoutPayload, deliveryInfo: null },
      { ...checkoutPayload, deliveryInfo: [checkoutPayload.deliveryInfo] },
      {
        ...checkoutPayload,
        deliveryInfo: { ...checkoutPayload.deliveryInfo, shippingAddress: '' },
      },
    ]) {
      await expectStatus(
        await api.post('/api/checkout/validate', { data }),
        400,
      );
      await expectStatus(await api.post('/api/checkout', { data }), 400);
    }
    expect(await db.order.count()).toBe(0);
    expect(
      await db.cart.findUnique({ where: { id: item.cartId } }),
    ).toMatchObject({ status: 'ACTIVE' });
    expect(
      await db.inventoryItem.findUnique({ where: { productId: book.id } }),
    ).toMatchObject({ stockQuantity: 5 });
  });

  test('rejects checkout when stock drops below a previously valid cart quantity', async ({
    account,
    db,
    product,
  }) => {
    const { api } = await account('Stock Customer');
    const light = await product('Desk Light', { stock: 2 });
    const item = await addToCart(api, light.id, 2);
    await db.inventoryItem.update({
      where: { productId: light.id },
      data: { stockQuantity: 1 },
    });

    const checkout = await api.post('/api/checkout', { data: checkoutPayload });
    await expectStatus(checkout, 422);
    expect(await checkout.json()).toMatchObject({
      code: 'BUSINESS_RULE_VIOLATION',
      message: expect.stringContaining('Insufficient stock'),
    });
    expect(await db.order.count()).toBe(0);
    expect(await db.inventoryMovement.count()).toBe(0);
    expect(
      await db.cart.findUnique({ where: { id: item.cartId } }),
    ).toMatchObject({ status: 'ACTIVE' });
  });
});

test.describe('Voucher application and redemption', () => {
  test('rejects unknown, expired, ineligible, and below-minimum vouchers without writing orders', async ({
    account,
    db,
    product,
    voucher,
  }) => {
    const { api } = await account('Voucher Customer');
    const phone = await product('Office Phone');
    const other = await product('Office Monitor');
    const item = await addToCart(api, phone.id);
    await voucher('EXPIRED', { expiresAt: new Date('2000-01-01T00:00:00Z') });
    await voucher('MINIMUM', { minimumOrderAmount: 200_000 });
    const scoped = await voucher('OTHER-PRODUCT', { scope: 'PRODUCT' });
    await db.voucherProduct.create({
      data: { voucherId: scoped.id, productId: other.id },
    });

    const invalidVouchers = [
      ['MISSING', 'invalid'],
      ['EXPIRED', 'expired'],
      ['MINIMUM', 'Minimum order amount'],
      ['OTHER-PRODUCT', 'not applicable'],
    ];
    for (const [voucherCode, reason] of invalidVouchers) {
      const applied = await api.post('/api/checkout/voucher', {
        data: { voucherCode },
      });
      await expectStatus(applied, 422);
      expect(await applied.json()).toMatchObject({
        code: 'BUSINESS_RULE_VIOLATION',
        message: expect.stringContaining(reason),
      });
      await expectStatus(
        await api.post('/api/checkout', {
          data: { ...checkoutPayload, voucherCode },
        }),
        422,
      );
    }

    expect(await db.order.count()).toBe(0);
    expect(await db.voucherRedemption.count()).toBe(0);
    expect(await db.inventoryMovement.count()).toBe(0);
    expect(
      await db.cart.findUnique({ where: { id: item.cartId } }),
    ).toMatchObject({ status: 'ACTIVE' });
  });

  test('applies a scoped discount to eligible items and rejects subsequent redemptions above the user limit', async ({
    account,
    db,
    product,
    voucher,
  }) => {
    const customer = await account('Repeat Buyer');
    const secondCustomer = await account('Later Buyer');
    const eligible = await product('Eligible Mouse', { price: 60_000 });
    const excluded = await product('Excluded Mouse', { price: 90_000 });
    const scoped = await voucher('MOUSEHALF', {
      scope: 'PRODUCT',
      discountType: 'PERCENT',
      discountValue: 50,
      usageLimit: 2,
      perUserLimit: 1,
    });
    await db.voucherProduct.create({
      data: { voucherId: scoped.id, productId: eligible.id },
    });
    const data = { ...checkoutPayload, voucherCode: scoped.code };
    await addToCart(customer.api, eligible.id);
    await addToCart(customer.api, excluded.id);

    const first = await customer.api.post('/api/checkout', { data });
    await expectStatus(first, 201);
    expect(await first.json()).toMatchObject({
      order: {
        subtotalAmount: '150000',
        discountAmount: '30000',
        totalAmount: '150000',
      },
    });
    const nextCart = await addToCart(customer.api, eligible.id);
    const perUserLimit = await customer.api.post('/api/checkout', { data });
    await expectStatus(perUserLimit, 422);
    expect(await perUserLimit.json()).toMatchObject({
      message: expect.stringContaining('for this user'),
    });
    expect(
      await db.cart.findUnique({ where: { id: nextCart.cartId } }),
    ).toMatchObject({ status: 'ACTIVE' });

    await addToCart(secondCustomer.api, eligible.id);
    await expectStatus(
      await secondCustomer.api.post('/api/checkout', { data }),
      201,
    );
    const limit = await customer.api.post('/api/checkout/voucher', {
      data: { voucherCode: scoped.code },
    });
    await expectStatus(limit, 422);
    expect(await limit.json()).toMatchObject({
      message: 'Voucher usage limit has been reached.',
    });
    expect(
      await db.voucherRedemption.findMany({ where: { voucherId: scoped.id } }),
    ).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ userId: customer.id }),
        expect.objectContaining({ userId: secondCustomer.id }),
      ]),
    );
    expect(
      await db.voucherRedemption.count({ where: { voucherId: scoped.id } }),
    ).toBe(2);
    expect(await db.order.count()).toBe(2);
  });
});
