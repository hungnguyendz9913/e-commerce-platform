import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { setTimeout } from 'node:timers/promises';

const base = process.env.SMOKE_BASE_URL || 'http://localhost:3000';
const mailpit = process.env.SMOKE_MAILPIT_URL || 'http://127.0.0.1:8025';
const email = 'smoke-' + randomUUID() + '@example.com';
const originalPassword = 'SmokeTest123!';
const newPassword = 'NewSmokeTest456!';

async function request(path, { payload, status, cookie } = {}) {
  const response = await fetch(new URL(path, base), {
    method: payload ? 'POST' : 'GET',
    headers: {
      ...(payload && { 'content-type': 'application/json' }),
      ...(cookie && { cookie }),
    },
    body: payload && JSON.stringify(payload),
    redirect: 'manual',
    signal: AbortSignal.timeout(20_000),
  });
  const expected = status ? response.status === status : response.ok;
  assert.ok(
    expected,
    new URL(path, base).pathname + ': unexpected HTTP ' + response.status,
  );
  return response;
}

async function pollMailpit(path, select) {
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    const response = await fetch(new URL(path, mailpit), {
      signal: AbortSignal.timeout(5_000),
    }).catch(() => null);
    if (response?.ok) {
      const result = select(await response.json());
      if (result) return result;
    }
    await setTimeout(500);
  }
  assert.fail('Mailpit did not return the expected result for ' + path);
}

const productPath = '/products/5eecae28-0bb9-4d9b-9b59-b43f8d4a6032';
const home = await request('/');
assert.ok(
  (await home.text()).includes(productPath),
  'Homepage must render the seeded product',
);
const catalog = await request(
  '/products?category=fefbea09-893f-4077-bb3a-9d2d87a215da&search=ShopVN%20Smoke%20Product',
);
assert.ok(
  (await catalog.text()).includes(productPath),
  'Storefront must render the product seeded into a PostgreSQL subcategory',
);
const product = await request(productPath);
assert.ok(
  (await product.text()).includes('ShopVN Smoke Product'),
  'Product detail must render the seeded product',
);

await request('/api/auth/register', {
  payload: {
    email,
    password: originalPassword,
    confirmPassword: originalPassword,
    fullName: 'Smoke Test',
  },
});
const login = await request('/api/auth/login', {
  payload: { email, password: originalPassword },
});
const cookies = login.headers.getSetCookie();
assert.ok(cookies.length >= 2, 'Login should set both session cookies');
assert.ok(
  cookies.every(
    (cookie) =>
      /;\s*Secure(?:;|$)/i.test(cookie) && /;\s*HttpOnly(?:;|$)/i.test(cookie),
  ),
  'Production session cookies must be Secure and HttpOnly',
);
const cookie = cookies.map((value) => value.split(';')[0]).join('; ');
await request('/api/auth/me', { cookie });

await request('/forgot-password');
await pollMailpit('/api/v1/info', (info) => info);
const unknown = await request('/api/auth/forgot-password', {
  payload: { email: 'unknown-' + email },
});
const known = await request('/api/auth/forgot-password', {
  payload: { email },
});
const unknownBody = await unknown.json();
const knownBody = await known.json();
assert.ok(
  JSON.stringify(knownBody) === JSON.stringify(unknownBody),
  'Reset response must be generic',
);
assert.ok(
  typeof knownBody.data?.message === 'string' &&
    Object.keys(knownBody).length === 1 &&
    Object.keys(knownBody.data).length === 1,
  'Forgot-password response must contain only a generic message',
);

const messageId = await pollMailpit(
  '/api/v1/messages',
  ({ messages }) =>
    messages?.find(({ To }) => To.some(({ Address }) => Address === email))?.ID,
);
const message = await pollMailpit(
  '/api/v1/message/' + encodeURIComponent(messageId),
  (result) => result,
);
assert.equal(message.Subject, 'Đặt lại mật khẩu ShopVN');
const link = message.Text.split(/\r?\n/).find((line) =>
  /^https?:\/\//.test(line),
);
assert.ok(link, 'Reset email must contain a link');

const resetUrl = URL.parse(link);
assert.ok(
  resetUrl?.origin === new URL(base).origin &&
    resetUrl.pathname === '/reset-password' &&
    !resetUrl.searchParams.has('token'),
  'Reset link must point to the public page and keep the token out of the HTTP URL',
);
const token = new URLSearchParams(resetUrl.hash.slice(1)).get('token');
assert.ok(token, 'Reset email must contain a token');
await request(resetUrl.pathname + resetUrl.search);

const reset = { token, password: newPassword, confirmPassword: newPassword };
await request('/api/auth/reset-password', { payload: reset });
await request('/api/auth/reset-password', { payload: reset, status: 400 });
await request('/api/auth/me', { cookie, status: 401 });
await request('/api/auth/login', {
  payload: { email, password: originalPassword },
  status: 401,
});
await request('/api/auth/login', { payload: { email, password: newPassword } });
console.log(
  'Smoke passed: database-backed catalog, registration, login, SMTP email, password reset, and session revocation.',
);
