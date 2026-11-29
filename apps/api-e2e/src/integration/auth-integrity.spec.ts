import {
  checkoutPayload,
  expect,
  TEST_PASSWORD,
  test,
} from './support/fixtures';

test.describe('Authentication and resource access with PostgreSQL', () => {
  test('registers one normalized account and rejects duplicate registration and bad credentials', async ({
    db,
    guest,
  }) => {
    const email = 'Customer@example.com';
    const data = {
      email,
      fullName: 'Integration Customer',
      password: TEST_PASSWORD,
      confirmPassword: TEST_PASSWORD,
    };

    const registration = await guest.post('/api/auth/register', { data });
    expect(registration.status()).toBe(201);
    expect(await registration.json()).toEqual({
      data: {
        id: expect.any(String),
        email: email.toLowerCase(),
        fullName: data.fullName,
        status: 'active',
        role: 'customer',
        createdAt: expect.any(String),
      },
    });
    const registered = await db.user.findUniqueOrThrow({
      where: { email: email.toLowerCase() },
    });
    expect(registered.passwordHash.startsWith('scrypt:')).toBe(true);
    expect(registered.passwordHash === TEST_PASSWORD).toBe(false);

    const duplicate = await guest.post('/api/auth/register', {
      data: { ...data, email: email.toLowerCase() },
    });
    expect(duplicate.status()).toBe(409);
    expect(await db.user.count({ where: { email: email.toLowerCase() } })).toBe(
      1,
    );

    const invalidLogin = await guest.post('/api/auth/login', {
      data: { email, password: 'WrongPassword345' },
    });
    expect(invalidLogin.status()).toBe(401);
    expect(await db.session.count()).toBe(0);

    const login = await guest.post('/api/auth/login', {
      data: { email, password: TEST_PASSWORD },
    });
    expect(login.status()).toBe(201);
    const { data: session } = await login.json();
    const identity = await guest.get('/api/auth/me', {
      headers: { Authorization: `Bearer ${session.accessToken}` },
    });
    expect(identity.status()).toBe(200);
    expect(await identity.json()).toMatchObject({
      data: {
        id: session.user.id,
        roles: ['customer'],
        email: email.toLowerCase(),
      },
    });
    expect(await db.session.count({ where: { userId: session.user.id } })).toBe(
      1,
    );
  });

  test('rejects an expired session for both access and refresh', async ({
    account,
    db,
    guest,
  }) => {
    const customer = await account('expired-session');
    const expiry = new Date('2000-01-01T00:00:00Z');
    const changed = await db.session.updateMany({
      where: { userId: customer.id },
      data: { expiresAt: expiry },
    });
    expect(changed.count).toBe(1);

    expect((await customer.api.get('/api/auth/me')).status()).toBe(401);
    const refresh = await guest.post('/api/auth/refresh', {
      data: { refreshToken: customer.refreshToken },
    });
    expect(refresh.status()).toBe(401);
    expect(
      await db.session.findFirstOrThrow({ where: { userId: customer.id } }),
    ).toMatchObject({ expiresAt: expiry, revokedAt: null });
  });

  test('rotates refresh tokens and persists revocation on logout', async ({
    account,
    db,
    guest,
  }) => {
    const customer = await account('logged-out');
    const rotate = await guest.post('/api/auth/refresh', {
      data: { refreshToken: customer.refreshToken },
    });
    expect(rotate.status()).toBe(201);
    const { data: next } = await rotate.json();
    expect(next.refreshToken).toEqual(expect.any(String));
    expect(next.refreshToken).not.toBe(customer.refreshToken);
    const priorRefresh = await guest.post('/api/auth/refresh', {
      data: { refreshToken: customer.refreshToken },
    });
    expect(priorRefresh.status()).toBe(401);

    const logout = await guest.post('/api/auth/logout', {
      headers: { Authorization: `Bearer ${next.accessToken}` },
    });
    expect(logout.status()).toBe(201);
    expect(await logout.json()).toEqual({ data: { success: true } });
    expect(
      await db.session.findFirstOrThrow({ where: { userId: customer.id } }),
    ).toMatchObject({ revokedAt: expect.any(Date) });
    expect((await customer.api.get('/api/auth/me')).status()).toBe(401);

    const revokedRefresh = await guest.post('/api/auth/refresh', {
      data: { refreshToken: next.refreshToken },
    });
    expect(revokedRefresh.status()).toBe(401);
  });

  test('resets the password once, revokes all sessions, and accepts the new password', async ({
    account,
    db,
    guest,
    resetMessages,
  }) => {
    const customer = await account('password-reset');
    const loginData = { email: customer.email, password: customer.password };
    const otherLogin = await guest.post('/api/auth/login', { data: loginData });
    expect(otherLogin.status()).toBe(201);
    const { data: otherSession } = await otherLogin.json();

    const requested = await guest.post('/api/auth/forgot-password', {
      data: { email: customer.email },
    });
    const unknown = await guest.post('/api/auth/forgot-password', {
      data: { email: 'unknown@example.com' },
    });
    expect(requested.status()).toBe(201);
    expect(unknown.status()).toBe(201);
    expect(await unknown.json()).toEqual(await requested.json());
    expect(resetMessages).toEqual([
      { email: customer.email, token: expect.any(String) },
    ]);

    const newPassword = 'UpdatedPassword456';
    const resetData = {
      token: resetMessages[0].token,
      password: newPassword,
      confirmPassword: newPassword,
    };
    const reset = await guest.post('/api/auth/reset-password', {
      data: resetData,
    });
    expect(reset.status()).toBe(201);

    const reuse = await guest.post('/api/auth/reset-password', {
      data: {
        ...resetData,
        password: 'AnotherPassword789',
        confirmPassword: 'AnotherPassword789',
      },
    });
    expect(reuse.status()).toBe(400);
    expect(
      await db.session.count({
        where: { userId: customer.id, revokedAt: { not: null } },
      }),
    ).toBe(2);
    expect((await customer.api.get('/api/auth/me')).status()).toBe(401);
    expect(
      (
        await guest.get('/api/auth/me', {
          headers: { Authorization: `Bearer ${otherSession.accessToken}` },
        })
      ).status(),
    ).toBe(401);

    const oldPassword = await guest.post('/api/auth/login', {
      data: loginData,
    });
    expect(oldPassword.status()).toBe(401);
    const updated = await guest.post('/api/auth/login', {
      data: { ...loginData, password: newPassword },
    });
    expect(updated.status()).toBe(201);
  });

  test('enforces guest, customer, and administrator route access', async ({
    account,
    guest,
  }) => {
    const customer = await account('role-customer');
    const admin = await account('role-admin', 'admin');

    expect((await guest.get('/api/orders')).status()).toBe(401);
    expect((await guest.get('/api/admin/orders')).status()).toBe(401);
    expect((await customer.api.get('/api/orders')).status()).toBe(200);
    expect((await customer.api.get('/api/admin/orders')).status()).toBe(403);
    expect((await admin.api.get('/api/admin/orders')).status()).toBe(200);
    expect((await admin.api.get('/api/orders')).status()).toBe(403);
  });

  test('keeps another customer’s cart and orders private and unchanged', async ({
    account,
    db,
    product,
  }) => {
    const owner = await account('order-owner');
    const other = await account('other-customer');
    const purchased = await product('private-order', { stock: 4 });
    const added = await owner.api.post('/api/cart/items', {
      data: { productId: purchased.id, quantity: 2 },
    });
    expect(added.status()).toBe(201);
    const cartItem = await db.cartItem.findFirstOrThrow({
      where: { productId: purchased.id, cart: { userId: owner.id } },
    });

    const otherItem = await product('other-cart-item', { stock: 1 });
    expect(
      (
        await other.api.post('/api/cart/items', {
          data: { productId: otherItem.id, quantity: 1 },
        })
      ).status(),
    ).toBe(201);
    const foreignItem = `/api/cart/items/${cartItem.id}`;
    expect(
      (await other.api.patch(foreignItem, { data: { quantity: 1 } })).status(),
    ).toBe(404);
    expect((await other.api.delete(foreignItem)).status()).toBe(404);
    expect(
      await db.cartItem.findUniqueOrThrow({ where: { id: cartItem.id } }),
    ).toMatchObject({ quantity: 2 });

    const checkout = await owner.api.post('/api/checkout', {
      data: checkoutPayload,
    });
    expect(checkout.status()).toBe(201);
    const { order } = await checkout.json();
    const orderPath = `/api/orders/${order.id}`;

    expect((await owner.api.get(orderPath)).status()).toBe(200);
    const otherHistory = await other.api.get('/api/orders');
    expect(otherHistory.status()).toBe(200);
    expect(await otherHistory.json()).toMatchObject({ data: [] });
    expect((await other.api.get(orderPath)).status()).toBe(404);
    const cancel = await other.api.post(`${orderPath}/cancel`, { data: {} });
    expect(cancel.status()).toBe(403);
    expect(
      await db.order.findUniqueOrThrow({
        where: { id: order.id },
        include: { statusHistories: true },
      }),
    ).toMatchObject({ status: 'PENDING', statusHistories: [] });
    expect(
      await db.inventoryItem.findUniqueOrThrow({
        where: { productId: purchased.id },
      }),
    ).toMatchObject({ stockQuantity: 2 });
    expect(
      await db.inventoryMovement.count({
        where: { productId: purchased.id, movementType: 'CANCELLATION' },
      }),
    ).toBe(0);
  });
});
