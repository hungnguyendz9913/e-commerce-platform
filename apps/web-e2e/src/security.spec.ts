import { expect, test } from './support/fixtures';

test('storefront sends security headers without framework disclosure', async ({
  page,
  baseURL,
}) => {
  expect(['127.0.0.1', 'localhost', '[::1]']).toContain(
    new URL(baseURL!).hostname,
  );
  const response = await page.goto('/products');
  expect(response?.status()).toBe(200);
  const headers = response!.headers();
  expect(headers['x-frame-options']).toBe('DENY');
  expect(headers['x-content-type-options']).toBe('nosniff');
  expect(headers['referrer-policy']).toBe('strict-origin-when-cross-origin');
  expect(headers['permissions-policy']).toBe(
    'camera=(), microphone=(), geolocation=()',
  );
  expect(headers['x-powered-by']).toBeUndefined();
  await expect(page.locator('html')).toHaveAttribute('lang', 'vi');
});

test('search input containing markup remains escaped text', async ({
  page,
  baseURL,
}) => {
  expect(['127.0.0.1', 'localhost', '[::1]']).toContain(
    new URL(baseURL!).hostname,
  );
  const payload =
    '<img id="injected-search" src=x onerror="document.body.dataset.injected=1">';
  await page.goto(`/products?search=${encodeURIComponent(payload)}`);
  await expect(page.getByRole('heading', { level: 1 })).toContainText(payload);
  await expect(page.locator('#injected-search')).toHaveCount(0);
  await expect(page.locator('a[href^="javascript:"]')).toHaveCount(0);
  expect(await page.locator('body').getAttribute('data-injected')).toBeNull();
});
