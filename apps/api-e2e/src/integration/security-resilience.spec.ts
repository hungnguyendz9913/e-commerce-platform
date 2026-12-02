import { Client } from 'pg';
import { expect, expectStatus, test, TEST_PASSWORD } from './support/fixtures';
import { getTestDatabaseTarget } from './support/database-target';

test('rejects privilege mass assignment and SQL-like input without changing users or schema', async ({
  guest,
  db,
  account,
}) => {
  const before = await db.user.count();
  const response = await guest.post('/api/auth/register', {
    data: {
      email: 'injected@example.test',
      fullName: 'Injected admin',
      password: TEST_PASSWORD,
      confirmPassword: TEST_PASSWORD,
      roles: ['admin'],
      status: 'active',
    },
  });
  await expectStatus(response, 400);
  expect(await db.user.count()).toBe(before);
  const customer = await account('security-customer');
  await expectStatus(await customer.api.get('/api/admin/products'), 403);
  const profile = await customer.api.get('/api/auth/me');
  const body = await profile.json();
  expect(body.data.roles).toEqual(['customer']);
  for (const field of [
    'passwordHash',
    'refreshTokenHash',
    'passwordResetTokenHash',
    'jwtSecret',
  ]) {
    expect(JSON.stringify(body)).not.toContain(field);
  }
  const search = await guest.get('/api/products', {
    params: { q: "'; DROP TABLE users; --" },
  });
  await expectStatus(search, 200);
  expect(await db.user.count()).toBe(before + 1);
});

test('disabled accounts lose access and cannot create another session', async ({
  guest,
  db,
  account,
}) => {
  const customer = await account('disabled-customer');
  await db.user.update({
    where: { id: customer.id },
    data: { status: 'INACTIVE' },
  });
  const count = await db.session.count({ where: { userId: customer.id } });
  await expectStatus(await customer.api.get('/api/auth/me'), 401);
  await expectStatus(
    await guest.post('/api/auth/login', {
      data: { email: customer.email, password: customer.password },
    }),
    401,
  );
  await expectStatus(
    await guest.post('/api/auth/refresh', {
      data: { refreshToken: customer.refreshToken },
    }),
    401,
  );
  expect(await db.session.count({ where: { userId: customer.id } })).toBe(
    count,
  );
});

test('concurrent refresh consumes a refresh token only once', async ({
  guest,
  account,
  db,
}) => {
  const customer = await account('refresh-race');
  const responses = await Promise.all(
    [1, 2].map(() =>
      guest.post('/api/auth/refresh', {
        data: { refreshToken: customer.refreshToken },
      }),
    ),
  );
  expect(responses.map((response) => response.status()).sort()).toEqual([
    201, 401,
  ]);
  expect(await db.session.count({ where: { userId: customer.id } })).toBe(1);
  const { data } = await responses
    .find((response) => response.status() === 201)!
    .json();
  const current = await guest.get('/api/auth/me', {
    headers: { Authorization: `Bearer ${data.accessToken}` },
  });
  await expectStatus(current, 200);
});

test('connection termination rolls back an uncommitted write and the application recovers', async ({
  db,
  guest,
  product,
}) => {
  const item = await product('Disconnect rollback');
  const target = getTestDatabaseTarget();
  const interrupted = new Client({ connectionString: target.connectionString });
  const controller = new Client({ connectionString: target.connectionString });
  // Terminate only this explicitly created test connection, never a pooled application connection.
  interrupted.on('error', () => undefined);
  await interrupted.connect();
  await controller.connect();
  try {
    await interrupted.query('BEGIN');
    const {
      rows: [identity],
    } = await interrupted.query<{ pid: number }>(
      'SELECT pg_backend_pid() AS pid',
    );
    await interrupted.query(
      'UPDATE inventory_items SET stock_quantity = 0 WHERE product_id = $1',
      [item.id],
    );
    const {
      rows: [result],
    } = await controller.query<{ terminated: boolean }>(
      'SELECT pg_terminate_backend($1) AS terminated',
      [identity.pid],
    );
    expect(result.terminated).toBe(true);
    await expect(interrupted.query('COMMIT')).rejects.toThrow();
    expect(
      await db.inventoryItem.findUniqueOrThrow({
        where: { productId: item.id },
      }),
    ).toMatchObject({ stockQuantity: 5 });
    await expectStatus(await guest.get(`/api/products/${item.id}`), 200);
  } finally {
    await interrupted.end().catch(() => undefined);
    await controller.end();
  }
});
