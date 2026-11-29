import { check, fail } from 'k6';
import http from 'k6/http';

const baseUrl = (__ENV.SHOPVN_K6_BASE_URL || 'http://localhost:3000').replace(
  /\/$/,
  '',
);
const fixture = {
  id: '5eecae28-0bb9-4d9b-9b59-b43f8d4a6032',
  categoryId: 'fefbea09-893f-4077-bb3a-9d2d87a215da',
  name: 'ShopVN Smoke Product',
};
const detailPath = `/products/${fixture.id}`;
const catalogPath = `/products?category=${fixture.categoryId}&search=${encodeURIComponent(fixture.name)}`;

export const options = {
  scenarios: {
    catalog: {
      executor: 'constant-arrival-rate',
      rate: 5,
      timeUnit: '1s',
      duration: '20s',
      preAllocatedVUs: 4,
      maxVUs: 8,
      gracefulStop: '5s',
    },
  },
  thresholds: {
    checks: ['rate==1'],
    dropped_iterations: ['count==0'],
    http_req_failed: ['rate==0'],
    'http_req_duration{name:catalog-list}': ['p(95)<1000'],
    'http_req_duration{name:catalog-detail}': ['p(95)<1000'],
  },
};

function get(path, name) {
  return http.get(`${baseUrl}${path}`, {
    redirects: 0,
    tags: { name },
    timeout: '3s',
  });
}

export function setup() {
  if (!/^http:\/\/(localhost|127\.0\.0\.1)(:\d{1,5})?$/.test(baseUrl)) {
    fail('Use a loopback HTTP URL for the disposable ShopVN stack');
  }

  const list = get(catalogPath, 'setup');
  const detail = get(detailPath, 'setup');

  if (
    list.status !== 200 ||
    !list.body?.includes(detailPath) ||
    detail.status !== 200 ||
    !detail.body?.includes(fixture.name)
  ) {
    fail(
      'Seed the disposable stack with deploy/smoke-fixture.sql before benchmarking',
    );
  }
}

export default function () {
  const list = get(catalogPath, 'catalog-list');
  check(list, {
    'catalog list returns 200 and the seeded product': (response) =>
      response.status === 200 && response.body?.includes(detailPath),
  });

  const detail = get(detailPath, 'catalog-detail');
  check(detail, {
    'catalog detail returns 200 and the seeded product name': (response) =>
      response.status === 200 && response.body?.includes(fixture.name),
  });
}
