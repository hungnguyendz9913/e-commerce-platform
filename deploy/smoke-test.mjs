import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

const base = process.env.SMOKE_BASE_URL || 'http://localhost:3000';
const email = `smoke-${randomUUID()}@example.com`;
const password = 'SmokeTest123!';
async function request(path, payload) {
  const response = await fetch(base + path, payload ? {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload),
  } : {});
  assert.ok(response.ok, `${path}: HTTP ${response.status} ${await response.clone().text()}`);
  return response;
}
await request('/');
await request('/api/auth/register', {
  email, password, confirmPassword: password, fullName: 'Smoke Test',
});
const login = await request('/api/auth/login', { email, password });
assert.ok(login.headers.get('set-cookie'), 'Login should set a session cookie');
console.log('Smoke passed: storefront, registration, login, database-backed API, auth cookie.');
