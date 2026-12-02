import { execFileSync } from 'node:child_process';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { localOrigin, testDatabase } from './target.mjs';
if (!/^shopvn-quality-[a-z0-9-]+$/.test(process.env.COMPOSE_PROJECT_NAME ?? ''))
  throw new Error(
    'Resilience requires a shopvn-quality-* disposable Compose project',
  );
const base = localOrigin(
  process.env.SHOPVN_K6_BASE_URL ?? 'http://127.0.0.1:3001',
);
const db = await testDatabase();
await db.end();
const fixture = JSON.parse(
  await readFile('test-output/performance/dataset.json', 'utf8'),
);
const account = fixture.users[0];
const findings = [];
const compose = (...args) =>
  execFileSync('docker', ['compose', ...args], {
    stdio: 'inherit',
    timeout: 180000,
  });
async function request(path, token, body) {
  return fetch(`${base}${path}`, {
    method: body ? 'POST' : 'GET',
    headers: {
      'content-type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
    signal: AbortSignal.timeout(5000),
  });
}
async function recover() {
  compose('up', '-d', '--wait', '--wait-timeout', '120', 'postgres', 'api');
  for (let i = 0; i < 60; i++) {
    try {
      if ((await request('/api/products')).ok) return;
    } catch {
      /* bounded readiness probe */
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error('Application failed to recover');
}
try {
  const login = await request('/api/auth/login', undefined, account);
  if (login.status !== 201) throw new Error('Fixture login failed');
  const token = (await login.json()).data.accessToken;
  const productId = fixture.products.at(-1).id;
  const added = await request('/api/cart/items', token, {
    productId,
    quantity: 1,
  });
  if (added.status !== 201) throw new Error('Fixture stock unavailable');
  const created = await request('/api/checkout', token, {
    paymentProvider: 'COD',
    deliveryInfo: {
      recipientName: 'Recovery Buyer',
      recipientPhone: '0901234567',
      shippingAddress: '1 Disposable Test Street',
    },
  });
  if (created.status !== 201) throw new Error('Fixture order failed');
  const { order } = await created.json();
  const before = await (await request(`/api/orders/${order.id}`, token)).json();
  for (const service of ['api', 'postgres']) {
    compose('stop', '--timeout', '1', service);
    let outageObserved = false;
    try {
      const response = await request(`/api/orders/${order.id}`, token);
      outageObserved = response.status >= 500;
      const text = await response.text();
      if (/password_hash|DATABASE_URL|SELECT .* FROM|stackTrace/.test(text))
        throw new Error('Sensitive diagnostic leaked during outage');
    } catch (error) {
      if (/Sensitive diagnostic/.test(error.message)) throw error;
      outageObserved = true;
    }
    if (!outageObserved)
      throw new Error(`Expected ${service} outage was not observed`);
    await recover();
    const response = await request(`/api/orders/${order.id}`, token);
    if (
      !response.ok ||
      JSON.stringify(await response.json()) !== JSON.stringify(before)
    )
      throw new Error(`Committed order changed after ${service} recovery`);
    findings.push({ service, outageObserved, committedOrderPreserved: true });
  }
  await mkdir('test-output/resilience', { recursive: true });
  await writeFile(
    'test-output/resilience/recovery.json',
    JSON.stringify(findings, null, 2),
  );
} finally {
  await recover();
}
