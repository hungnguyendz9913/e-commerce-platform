import type { Page } from '@playwright/test';
import { reloadPaymentResult } from './support/navigation';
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
  expect(
    await page.evaluate(
      () =>
        document.documentElement.scrollWidth >
        document.documentElement.clientWidth,
    ),
  ).toBe(false);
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
  await reloadPaymentResult(result);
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
  await expect(
    page
      .getByRole('region', { name: 'Tóm tắt đơn hàng' })
      .getByText('Đã thanh toán', { exact: true }),
  ).toBeVisible();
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
  await reloadPaymentResult(page);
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

test('an earlier result follows the order across tabs and preserves both attempts in customer history', async ({
  page,
  product,
}) => {
  await openCheckout(page, product.id);
  await page.getByRole('button', { name: 'Mô phỏng thất bại' }).click();
  await expect(
    page.getByRole('heading', { name: 'Thanh toán thất bại' }),
  ).toBeVisible();
  const oldResult = await page.context().newPage();
  try {
    await oldResult.goto(page.url());
    await expect(
      oldResult.getByRole('button', { name: 'Thử thanh toán lại' }),
    ).toBeVisible();

    await page.getByRole('button', { name: 'Thử thanh toán lại' }).click();
    await expect(page).toHaveURL(/\/payment\/mock\/[0-9a-f-]+$/);
    await expect(
      oldResult.getByRole('heading', { name: 'Đang chờ xác nhận thanh toán' }),
    ).toBeVisible();
    await expect(oldResult.getByText('Thanh toán lỗi')).toBeVisible();
    await expect(
      oldResult.getByRole('button', { name: 'Thử thanh toán lại' }),
    ).toHaveCount(0);
    await expect(
      oldResult.getByRole('link', { name: 'Tiếp tục thanh toán' }),
    ).toHaveCount(0);

    await page.getByRole('button', { name: 'Mô phỏng thành công' }).click();
    await expect(
      oldResult.getByRole('heading', { name: 'Thanh toán thành công' }),
    ).toBeVisible();
    await reloadPaymentResult(oldResult);
    await expect(
      oldResult.getByRole('heading', { name: 'Thanh toán thành công' }),
    ).toBeVisible();
    await expect(oldResult.getByText('Thanh toán lỗi')).toBeVisible();
    await expect(
      oldResult.getByRole('button', { name: 'Thử thanh toán lại' }),
    ).toHaveCount(0);
    await expect(
      oldResult.getByRole('link', { name: 'Tiếp tục thanh toán' }),
    ).toHaveCount(0);

    await oldResult.getByRole('link', { name: 'Xem đơn hàng' }).click();
    const history = oldResult.getByRole('region', {
      name: 'Lịch sử thanh toán',
    });
    await expect(history.getByRole('heading', { level: 3 })).toHaveText([
      'Lần thanh toán #2',
      'Lần thanh toán #1',
    ]);
    const paid = history.getByRole('listitem').filter({
      has: oldResult.getByRole('heading', { name: 'Lần thanh toán #2' }),
    });
    await expect(paid.getByText('Mới nhất')).toBeVisible();
    await expect(
      paid.getByText('Đã thanh toán', { exact: true }),
    ).toBeVisible();
    await expect(paid.getByText(/^mock_/)).toBeVisible();
    await expect(paid.getByText('Ví điện tử')).toBeVisible();
    await expect(
      paid.getByRole('list', { name: 'Thay đổi trạng thái' }),
    ).toContainText('Đã thanh toán');
    const failed = history.getByRole('listitem').filter({
      has: oldResult.getByRole('heading', { name: 'Lần thanh toán #1' }),
    });
    await expect(
      failed.getByText('Thanh toán lỗi', { exact: true }),
    ).toBeVisible();
    await failed.getByRole('link', { name: 'Xem kết quả lần này' }).click();
    await expect(
      oldResult.getByRole('heading', { name: 'Thanh toán thành công' }),
    ).toBeVisible();
    await expect(oldResult.getByText('Thanh toán lỗi')).toBeVisible();
  } finally {
    await oldResult.close();
  }
});

test('canceling the order clears retry permission on the original failed result', async ({
  page,
  product,
}) => {
  await openCheckout(page, product.id);
  await page.getByRole('button', { name: 'Mô phỏng thất bại' }).click();
  await expect(
    page.getByRole('button', { name: 'Thử thanh toán lại' }),
  ).toBeVisible();
  const originalResult = page.url();

  await page.getByRole('link', { name: 'Xem đơn hàng' }).click();
  await page.getByRole('button', { name: 'Hủy đơn hàng', exact: true }).click();
  await page.getByRole('button', { name: 'Hủy đơn', exact: true }).click();
  await expect(
    page
      .getByRole('region', { name: 'Tóm tắt đơn hàng' })
      .getByText('Đã hủy', { exact: true })
      .first(),
  ).toBeVisible();

  await page.goto(originalResult);
  await expect(
    page.getByRole('heading', { name: 'Thanh toán đã hủy' }),
  ).toBeVisible();
  await expect(page.getByText('Thanh toán lỗi')).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Thử thanh toán lại' }),
  ).toHaveCount(0);
  await expect(
    page.getByRole('link', { name: 'Tiếp tục thanh toán' }),
  ).toHaveCount(0);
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
    await reloadPaymentResult(page);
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

test('payment result is ready before cosmetic resources finish', async ({
  page,
  product,
  navigationDiagnostics,
}, testInfo) => {
  await openCheckout(page, product.id);
  const gateway = page.url();
  await page.getByRole('button', { name: 'Mô phỏng thất bại' }).click();
  await expect(
    page.getByRole('heading', { name: 'Thanh toán thất bại' }),
  ).toBeVisible();
  const reference = await page.getByText(/^ORD-\d+-\d+$/).innerText();
  let releaseImage!: () => void;
  const imageReleased = new Promise<void>((resolve) => {
    releaseImage = resolve;
  });
  let imageStarted!: () => void;
  const imageRequested = new Promise<void>((resolve) => {
    imageStarted = resolve;
  });
  await page.route('**/__quality/pending-image.gif', async (route) => {
    imageStarted();
    await imageReleased;
    await route.fulfill({
      contentType: 'image/gif',
      body: Buffer.from(
        'R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7',
        'base64',
      ),
    });
  });
  await page.addInitScript(() => {
    document.addEventListener(
      'DOMContentLoaded',
      () => {
        if (location.pathname !== '/payment-result') return;
        const image = document.createElement('img');
        image.id = 'pending-cosmetic-image';
        image.alt = '';
        image.src = '/__quality/pending-image.gif';
        document.body.append(image);
      },
      { once: true },
    );
  });
  try {
    await reloadPaymentResult(page);
    await imageRequested;
    const navigation = await navigationDiagnostics.snapshot();
    expect(navigation.documentState?.readyState).toBe('interactive');
    expect(
      navigation.pendingRequests.some(
        (request) => request.pathname === '/__quality/pending-image.gif',
      ),
    ).toBe(true);
    await testInfo.attach('pending-image-navigation-state', {
      body: JSON.stringify(navigation, null, 2),
      contentType: 'application/json',
    });
    await expect(page.locator('#pending-cosmetic-image')).toBeAttached();
    await expect(
      page.getByRole('heading', { name: 'Thanh toán thất bại' }),
    ).toBeVisible();
    await expect(page.getByText(reference, { exact: true })).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'Thử thanh toán lại' }),
    ).toBeEnabled();
    // The regression is document/business readiness before load. WebKit's
    // click stability check can wait for rendering while the image is pending;
    // finish the cosmetic request before the ordinary pointer journey.
    releaseImage();
    await page.unrouteAll({ behavior: 'wait' });
    await page.getByRole('button', { name: 'Thử thanh toán lại' }).click();
    await expect(page).toHaveURL(/\/payment\/mock\/[0-9a-f-]+$/);
    expect(page.url()).not.toBe(gateway);
    await expect(page.getByText(reference, { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Mô phỏng thành công' }).click();
    await expect(
      page.getByRole('heading', { name: 'Thanh toán thành công' }),
    ).toBeVisible();
  } finally {
    releaseImage();
  }
});
