import { check, fail } from 'k6';
import http from 'k6/http';
import { Counter, Rate, Trend } from 'k6/metrics';
import exec from 'k6/execution';
import encoding from 'k6/encoding';
const fixture = JSON.parse(
  open(__ENV.SHOPVN_PERF_DATA ?? '../../test-output/performance/dataset.json'),
);
const base = (__ENV.SHOPVN_K6_BASE_URL ?? fixture.baseURL).replace(/\/$/, '');
if (!/^http:\/\/(localhost|127\.0\.0\.1)(:\d{1,5})?$/.test(base))
  fail('Use the direct loopback API on a disposable deployment');
if (__ENV.SHOPVN_PERF_DISPOSABLE !== 'true')
  fail('Set SHOPVN_PERF_DISPOSABLE=true for the dedicated test dataset');
const profile = __ENV.SHOPVN_PERF_PROFILE ?? 'smoke';
const workload = __ENV.SHOPVN_PERF_WORKLOAD ?? 'mixed';
const workloads = [
  'browse',
  'search',
  'auth',
  'cart',
  'checkout',
  'flash',
  'payment',
  'mixed',
];
if (!workloads.includes(workload)) fail('Unknown workload');
const maxUsers = fixture.users.length;
const stages = {
  smoke: [{ duration: '10s', target: Math.min(2, maxUsers) }],
  load: [
    { duration: '30s', target: Math.min(10, maxUsers) },
    { duration: '2m', target: Math.min(10, maxUsers) },
  ],
  stress: [5, 10, 20, 40].map((vus) => ({
    duration: '1m',
    target: Math.min(vus, maxUsers),
  })),
  spike: [
    { duration: '10s', target: 1 },
    { duration: '1s', target: maxUsers },
    { duration: '30s', target: maxUsers },
    { duration: '10s', target: 1 },
  ],
  soak: [
    { duration: '30s', target: Math.min(10, maxUsers) },
    { duration: '30m', target: Math.min(10, maxUsers) },
  ],
};
if (!stages[profile]) fail('Unknown profile');
const operations = new Counter('business_operations');
const rejections = new Counter('business_rejections');
const unexpected = new Rate('unexpected_failures');
const latency = new Trend('business_duration', true);
export const options = {
  scenarios: {
    commerce: {
      executor: 'ramping-vus',
      startVUs: 0,
      stages: stages[profile],
      gracefulRampDown: '10s',
    },
  },
  summaryTrendStats: ['avg', 'min', 'med', 'p(95)', 'p(99)', 'max'],
  thresholds: {
    checks: ['rate==1'],
    unexpected_failures: ['rate==0'],
    dropped_iterations: ['count==0'],
    business_operations: ['count>0'],
    ...(workload === 'mixed'
      ? {
          'business_operations{workload:checkout}': ['count>0'],
          'business_operations{workload:payment}': ['count>0'],
        }
      : {}),
  },
  // Expected 409/422 business refusals are measured separately; network/5xx failures always fail checks.
};
let token;
let refreshToken;
let tokenDeadline = 0;
let diagnostics = 0;
const params = (name) => ({
  headers: {
    'content-type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  },
  tags: { name },
  timeout: '10s',
  redirects: 0,
});
function request(method, path, body, name, accepted = [200]) {
  const response = http.request(
    method,
    `${base}${path}`,
    body === undefined ? null : JSON.stringify(body),
    params(name),
  );
  const ok = accepted.includes(response.status);
  check(response, { 'expected HTTP/business status': () => ok });
  unexpected.add(!ok, { operation: name, status: String(response.status) });
  if (!ok && diagnostics++ < 3) {
    console.error(
      JSON.stringify({
        operation: name,
        status: response.status,
        transportError: response.error_code || null,
      }),
    );
  }
  return response;
}
function authenticate() {
  const account = fixture.users[(exec.vu.idInTest - 1) % maxUsers];
  const response = request('POST', '/api/auth/login', account, 'auth', [201]);
  if (response.status !== 201) return false;
  rememberSession(response);
  return true;
}
function rememberSession(response) {
  token = response.json('data.accessToken');
  refreshToken = response.json('data.refreshToken');
  if (typeof token !== 'string' || typeof refreshToken !== 'string')
    fail('Session response missing tokens');
  const claims = JSON.parse(
    encoding.b64decode(token.split('.')[1], 'rawurl', 's'),
  );
  if (!Number.isFinite(claims.exp)) fail('Access token missing expiry');
  tokenDeadline = claims.exp * 1000 - 30000;
}
function ensureSession() {
  if (!token) return authenticate();
  if (Date.now() < tokenDeadline) return true;
  const response = request(
    'POST',
    '/api/auth/refresh',
    { refreshToken },
    'refresh',
    [201],
  );
  if (response.status !== 201) return false;
  rememberSession(response);
  return true;
}
export function setup() {
  if (workload === 'payment' || workload === 'mixed') {
    const response = request(
      'GET',
      '/api/payments/methods',
      undefined,
      'setup',
    );
    if (response.status !== 200 || response.json('mockEnabled') !== true)
      fail('Enable the signed simulator on the disposable benchmark stack');
  }
}
function clearCart() {
  const response = request(
    'DELETE',
    '/api/cart',
    undefined,
    'clear-cart',
    [200, 404],
  );
  if (
    response.status === 404 &&
    !check(response, {
      'only an absent active cart is an expected 404': (r) =>
        r.json('message') === 'Active cart not found',
    })
  )
    unexpected.add(true);
  return (
    response.status === 200 ||
    (response.status === 404 &&
      response.json('message') === 'Active cart not found')
  );
}
function purchase(flash, online) {
  if (!clearCart()) return false;
  const product =
    fixture.products[
      flash ? 0 : 1 + ((exec.vu.idInTest - 1) % (fixture.products.length - 1))
    ];
  const added = request(
    'POST',
    '/api/cart/items',
    { productId: product.id, quantity: 1 },
    'add-cart',
    [201, 422],
  );
  if (added.status !== 201) {
    if (added.status === 422) rejections.add(1);
    return false;
  }
  const response = request(
    'POST',
    '/api/checkout',
    {
      paymentProvider: online ? 'MOCK' : 'COD',
      deliveryInfo: {
        recipientName: 'Quality Buyer',
        recipientPhone: '0901234567',
        shippingAddress: '1 Disposable Test Street',
      },
    },
    'checkout',
    [201, 409, 422],
  );
  if (response.status !== 201) {
    if ([409, 422].includes(response.status)) rejections.add(1);
    return false;
  }
  if (online) {
    const paymentId = response.json('payment.id');
    if (typeof paymentId !== 'string')
      fail('Online checkout missing payment ID');
    const failed = request(
      'POST',
      `/api/payments/mock/${paymentId}/outcome`,
      { outcome: 'FAILED' },
      'payment-fail',
      [200],
    );
    if (failed.status !== 200) return false;
    const retry = request(
      'POST',
      '/api/payments/create',
      { orderId: response.json('order.id'), retryOf: paymentId },
      'payment-retry',
      [201],
    );
    if (retry.status !== 201) return false;
    const next = retry.json('payment.id');
    const paid = request(
      'POST',
      `/api/payments/mock/${next}/outcome`,
      { outcome: 'SUCCEEDED' },
      'payment-success',
      [200],
    );
    if (
      !check(paid, {
        'payment settled once': (r) =>
          r.status === 200 && r.json('orderPaymentStatus') === 'SUCCEEDED',
      })
    ) {
      unexpected.add(true);
      return false;
    }
    // Simulator signs and delivers a real callback; duplicate delivery must remain inert.
    request(
      'POST',
      `/api/payments/mock/${next}/outcome`,
      { outcome: 'SUCCEEDED' },
      'payment-replay',
      [200],
    );
  }
  return true;
}
export default function () {
  const started = Date.now();
  const selected =
    workload === 'mixed'
      ? ['browse', 'search', 'cart', 'checkout', 'payment'][
          exec.scenario.iterationInTest % 5
        ]
      : workload;
  let success = false;
  if (selected === 'browse') {
    success =
      request('GET', '/api/products?limit=20', undefined, 'browse').status ===
      200;
  } else if (selected === 'search') {
    const response = request(
      'GET',
      `/api/products?q=Quality&categoryId=${fixture.categoryId}&minPrice=1&maxPrice=50000&inStock=true&sortBy=price&sortOrder=asc&limit=10`,
      undefined,
      'search',
    );
    success = check(response, {
      'search has pagination schema': (r) =>
        r.status === 200 &&
        Array.isArray(r.json('data')) &&
        Number.isInteger(r.json('meta.total')),
    });
    if (!success) unexpected.add(true);
  } else if (selected === 'auth') {
    success = authenticate();
  } else {
    if (!ensureSession()) return;
    if (selected === 'cart') {
      if (!clearCart()) return;
      const response = request(
        'POST',
        '/api/cart/items',
        { productId: fixture.products[1].id, quantity: 1 },
        'add-cart',
        [201, 422],
      );
      if (response.status === 422) rejections.add(1);
      success =
        response.status === 201 &&
        request('GET', '/api/cart', undefined, 'read-cart').status === 200;
    } else success = purchase(selected === 'flash', selected === 'payment');
  }
  if (success) operations.add(1, { workload: selected });
  latency.add(Date.now() - started, { workload: selected });
}
