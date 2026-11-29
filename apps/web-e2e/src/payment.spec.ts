import type { Page } from '@playwright/test';
import {
  adminAccount,
  delivery,
  expect,
  login,
  test,
} from './support/fixtures';

async function openCheckout(page: Page, productId: string) {
  await expect(
    await page.request.post('/api/cart/items', {
      data: { productId, quantity: 1 },
    }),
  ).toBeOK();
  await page.goto('/checkout');
  await page.getByLabel('Người nhận').fill(delivery.recipientName);
  await page.getByLabel('Số điện thoại').fill(delivery.recipientPhone);
  await page.getByLabel('Địa chỉ', { exact: true }).fill(delivery.street);
  await page.getByLabel('Quận/huyện').fill(delivery.district);
  await page.getByLabel('Tỉnh/thành phố').fill(delivery.city);
  await page
    .getByRole('radio', { name: /Thanh toán trực tuyến mô phỏng/ })
    .check();
  await page.getByRole('button', { name: 'Đặt hàng', exact: true }).click();
  await expect(
    page.getByRole('heading', { name: 'Cổng thanh toán mô phỏng' }),
  ).toBeVisible();
  await expect(
    page.getByText(
      'Đây là giao dịch thử nghiệm. Không phát sinh thanh toán thật.',
    ),
  ).toBeVisible();
  await expect(page).toHaveURL(/\/payment\/mock\/[0-9a-f-]+$/);
}

test.beforeEach(async ({ page, request, customer }) => {
  await expect(
    await request.post('/api/auth/register', {
      data: { ...customer, confirmPassword: customer.password },
    }),
  ).toBeOK();
  await page.goto('/login');
  await login(page, customer);
  await expect(page.getByRole('button', { name: 'Đăng xuất' })).toBeVisible();
});

test('checks out through the mock gateway and verifies matching customer and admin payment states', async ({
  page,
  browser,
  product,
}, testInfo) => {
  await openCheckout(page, product.id);
  const paymentId = new URL(page.url()).pathname.split('/').at(-1);
  const result = await page.context().newPage();
  await result.goto(`/payment-result?paymentId=${paymentId}&status=success`);
  await expect(
    result.getByRole('heading', { name: 'Đang chờ xác nhận thanh toán' }),
  ).toBeVisible();
  await result.reload();
  await expect(
    result.getByRole('heading', { name: 'Đang chờ xác nhận thanh toán' }),
  ).toBeVisible();

  await page.getByRole('button', { name: 'Mô phỏng thành công' }).click();
  await expect(
    result.getByRole('heading', { name: 'Thanh toán thành công' }),
  ).toBeVisible();
  await expect(
    page.getByRole('heading', { name: 'Thanh toán thành công' }),
  ).toBeVisible();
  await page.getByRole('link', { name: 'Xem đơn hàng' }).click();
  await expect(page.getByText('Đã thanh toán', { exact: true })).toBeVisible();
  const orderId = new URL(page.url()).pathname.split('/').at(-1);

  const adminContext = await browser.newContext({
    baseURL: testInfo.project.use.baseURL,
    ignoreHTTPSErrors: testInfo.project.use.ignoreHTTPSErrors,
  });
  try {
    const adminPage = await adminContext.newPage();
    await adminPage.goto('/login');
    await login(adminPage, adminAccount);
    await expect(adminPage).toHaveURL(/\/admin\/?$/);
    await adminPage.goto(`/admin/orders/${orderId}`);
    const attempt = adminPage.getByText('MOCK · Lần 1', { exact: true });
    await expect(attempt).toBeVisible();
    await expect(adminPage.getByText(/^Mã giao dịch mock_/)).toBeVisible();
    await expect(
      adminPage.getByRole('list', { name: 'Lịch sử thanh toán' }),
    ).toContainText('Thành công');
  } finally {
    await adminContext.close();
    await result.close();
  }
});

test('a failed payment stays failed after refresh and can be retried on the same order', async ({
  page,
  product,
}) => {
  await openCheckout(page, product.id);
  const originalGateway = page.url();
  await page.getByRole('button', { name: 'Mô phỏng thất bại' }).click();
  await expect(
    page.getByRole('heading', { name: 'Thanh toán thất bại' }),
  ).toBeVisible();
  const reference = await page.getByText(/^ORD-\d+-\d+$/).innerText();
  await page.reload();
  await expect(
    page.getByRole('heading', { name: 'Thanh toán thất bại' }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Thử thanh toán lại' }).click();
  await expect(page).toHaveURL(/\/payment\/mock\/[0-9a-f-]+$/);
  expect(page.url()).not.toBe(originalGateway);
  await expect(page.getByText(reference, { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Mô phỏng thành công' }).click();
  await expect(
    page.getByRole('heading', { name: 'Thanh toán thành công' }),
  ).toBeVisible();
});

for (const scenario of [
  {
    button: 'Mô phỏng hủy thanh toán',
    title: 'Thanh toán đã hủy',
    retry: true,
  },
  {
    button: 'Mô phỏng hết thời gian',
    title: 'Thanh toán đã hết hạn',
    retry: false,
  },
]) {
  test(`shows ${scenario.title}`, async ({ page, product }) => {
    await openCheckout(page, product.id);
    await page.getByRole('button', { name: scenario.button }).click();
    await expect(
      page.getByRole('heading', { name: scenario.title }),
    ).toBeVisible();
    await page.reload();
    await expect(
      page.getByRole('heading', { name: scenario.title }),
    ).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'Thử thanh toán lại' }),
    ).toHaveCount(scenario.retry ? 1 : 0);
    await page.getByRole('link', { name: 'Xem đơn hàng' }).click();
    await expect(
      page
        .getByText(scenario.retry ? 'Đã hủy' : 'Thanh toán hết hạn', {
          exact: true,
        })
        .first(),
    ).toBeVisible();
  });
}
