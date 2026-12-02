import AxeBuilder from '@axe-core/playwright';
import type { Page, TestInfo } from '@playwright/test';
import {
  adminAccount,
  expect,
  login,
  smokeProduct,
  test,
} from './support/fixtures';
async function accessible(page: Page, testInfo: TestInfo) {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  await testInfo.attach('axe-results', {
    body: JSON.stringify(results, null, 2),
    contentType: 'application/json',
  });
  expect(results.violations).toEqual([]);
}
test('axe WCAG 2.2 AA home', async ({ page }, testInfo) => {
  const response = await page.goto('/');
  expect(response?.status()).toBe(200);
  await expect(page.getByRole('main')).toBeVisible();
  await accessible(page, testInfo);
});
for (const [path, heading] of [
  ['/products', 'Tất cả sản phẩm'],
  [`/products/${smokeProduct.id}`, smokeProduct.name],
  ['/login', 'Đăng nhập ShopVN'],
  ['/register', 'Tạo tài khoản mới'],
] as const) {
  test(`axe WCAG 2.2 AA public ${path}`, async ({ page }, testInfo) => {
    const response = await page.goto(path);
    expect(response?.status()).toBe(200);
    await expect(page.getByRole('main')).toBeVisible();
    await expect(
      page.getByRole('heading', { name: heading, exact: true }).first(),
    ).toBeVisible();
    await accessible(page, testInfo);
  });
}
const customerPages: Array<[string, (id: string) => string]> = [
  ['populated cart', () => '/cart'],
  ['populated checkout', () => '/checkout'],
  ['account overview', () => '/customer'],
  ['profile', () => '/customer/profile'],
  ['payment result', (id) => `/payment-result?orderId=${id}`],
  ['order detail', (id) => `/customer/orders/${id}`],
];
for (const [name, route] of customerPages) {
  test(`axe authenticated ${name}`, async ({
    page,
    customer,
    purchase,
  }, testInfo) => {
    await page.goto('/login');
    await login(page, customer);
    await expect(page.getByRole('button', { name: 'Đăng xuất' })).toBeVisible();
    await page.goto(`/products/${purchase.product.id}`);
    await page
      .getByRole('button', { name: 'Thêm vào giỏ', exact: true })
      .click();
    await expect(
      page.getByText(`Đã thêm ${purchase.product.name} vào giỏ hàng.`),
    ).toBeVisible();
    await page.goto(route(purchase.id));
    await expect(page.getByRole('main')).toBeVisible();
    await expect(page.getByText(/Đang tải/)).toHaveCount(0);
    await accessible(page, testInfo);
  });
}
test('axe administrator dashboard', async ({ page }, testInfo) => {
  await page.goto('/login');
  await login(page, adminAccount);
  await expect(page.getByRole('button', { name: 'Đăng xuất' })).toBeVisible();
  await page.goto('/admin');
  await expect(
    page
      .getByRole('main')
      .getByRole('heading', { name: 'Tổng quan', level: 2, exact: true }),
  ).toBeVisible();
  await accessible(page, testInfo);
});
test('keyboard users can move between named login controls with visible focus', async ({
  page,
}) => {
  await page.goto('/login');
  const email = page.getByLabel('Email', { exact: true });
  await email.focus();
  await expect(email).toBeFocused();
  await expect(email).not.toHaveCSS('box-shadow', 'none');
  await page.keyboard.press('Tab');
  await expect(page.getByLabel('Mật khẩu', { exact: true })).toBeFocused();
});
