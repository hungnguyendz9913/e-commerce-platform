import AxeBuilder from '@axe-core/playwright';
import type { Locator, Page, Request, TestInfo } from '@playwright/test';
import {
  adminAccount,
  expect,
  login,
  smokeProduct,
  test,
  vnd,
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
const addedQuantity = 2;

async function addProduct(page: Page, product: { id: string; name: string }) {
  await page.goto(`/products/${product.id}`);
  await page
    .getByRole('spinbutton', { name: 'Số lượng', exact: true })
    .fill(String(addedQuantity));
  const [mutation] = await Promise.all([
    page.waitForResponse(
      (response) =>
        new URL(response.url()).pathname === '/api/cart/items' &&
        response.request().method() === 'POST',
    ),
    page.getByRole('button', { name: 'Thêm vào giỏ', exact: true }).click(),
  ]);
  expect(mutation.status()).toBe(201);
  await expect(
    page.getByText(`Đã thêm ${product.name} vào giỏ hàng.`),
  ).toBeVisible();
}

async function expectPersistedProduct(page: Page, productId: string) {
  const response = await page.request.get('/api/cart');
  expect(response.status()).toBe(200);
  const { items } = (await response.json()) as {
    items: { productId: string; quantity: number }[];
  };
  expect(
    items.map(({ productId, quantity }) => ({ productId, quantity })),
  ).toEqual([{ productId, quantity: addedQuantity }]);
}

type DestinationState = {
  main: Locator;
  email: string;
  productName: string;
  unitPrice: number;
  orderNumber: string;
};

const orderReference = ({ main, orderNumber }: DestinationState) =>
  expect(main.getByText(orderNumber, { exact: true })).toBeVisible();

const customerPages = [
  [
    'populated cart',
    () => '/cart',
    'Giỏ hàng',
    ({ main, productName, unitPrice }: DestinationState) => {
      const item = main.getByRole('article').filter({
        has: main
          .page()
          .getByRole('heading', { name: productName, exact: true }),
      });
      return expect(
        item.getByText(vnd(unitPrice * addedQuantity), { exact: true }),
      ).toBeVisible();
    },
  ],
  [
    'populated checkout',
    () => '/checkout',
    'Thanh toán',
    async ({ main, productName }: DestinationState) => {
      await expect(main.getByText(productName, { exact: true })).toBeVisible();
      await expect(
        main.getByText(`Số lượng: ${addedQuantity}`, { exact: true }),
      ).toBeVisible();
    },
  ],
  [
    'account overview',
    () => '/customer',
    'Tổng quan tài khoản',
    orderReference,
  ],
  [
    'profile',
    () => '/customer/profile',
    'Hồ sơ cá nhân',
    ({ main, email }: DestinationState) =>
      expect(
        main.getByRole('textbox', { name: 'Email', exact: true }),
      ).toHaveValue(email),
  ],
  [
    'payment result',
    (id: string) => `/payment-result?orderId=${id}`,
    'Đặt hàng thành công',
    orderReference,
  ],
  [
    'order detail',
    (id: string) => `/customer/orders/${id}`,
    'Chi tiết đơn hàng',
    orderReference,
  ],
] as const;

for (const [name, route, heading, assertState] of customerPages) {
  test(`axe authenticated ${name}`, async ({
    page,
    customer,
    purchase,
  }, testInfo) => {
    await page.goto('/login');
    await login(page, customer);
    await expect(page.getByRole('button', { name: 'Đăng xuất' })).toBeVisible();
    await addProduct(page, purchase.product);

    const destination = route(purchase.id);
    const response = await page.goto(destination);
    expect(response?.status()).toBe(200);
    await expect(page).toHaveURL(destination);
    const main = page.getByRole('main');
    await expect(main).toBeVisible();
    await expect(
      main.getByRole('heading', { name: heading, level: 1, exact: true }),
    ).toBeVisible();
    await assertState({
      main,
      email: customer.email,
      productName: purchase.product.name,
      unitPrice: purchase.product.price,
      orderNumber: purchase.orderNumber,
    });
    await expect(page.getByText(/Đang tải/)).toHaveCount(0);
    await expectPersistedProduct(page, purchase.product.id);
    await accessible(page, testInfo);
  });
}

async function interruptProductRefresh(
  page: Page,
  source: string,
  destination: string,
) {
  const isDocumentFor = (request: Request, path: string) =>
    request.isNavigationRequest() && new URL(request.url()).pathname === path;
  const productReloads: string[] = [];
  let mutationConfirmed = false;
  let pendingRefresh = false;
  page.on('response', (response) => {
    if (
      new URL(response.url()).pathname === '/api/cart/items' &&
      response.request().method() === 'POST' &&
      response.status() === 201
    )
      mutationConfirmed = true;
  });
  page.on('request', (request) => {
    if (mutationConfirmed && isDocumentFor(request, source)) {
      productReloads.push(source);
    }
  });

  await page.route(
    (url) => url.pathname === source && url.searchParams.has('_rsc'),
    async (route) => {
      if (!mutationConfirmed) {
        await route.continue();
        return;
      }
      pendingRefresh = true;
      // Keep a product refresh in flight until the competing document request starts.
      await page.waitForRequest((request) =>
        isDocumentFor(request, destination),
      );
      await route.abort();
    },
  );
  await page.route(
    (url) => url.pathname === destination && !url.search,
    async (route) => {
      if (pendingRefresh && isDocumentFor(route.request(), destination)) {
        // A stale refresh fallback must have an opportunity to interrupt the navigation.
        await page.waitForRequest((request) => isDocumentFor(request, source));
      }
      await route.continue();
    },
  );

  return productReloads;
}

for (const [destination, heading] of [
  ['/cart', 'Giỏ hàng'],
  ['/customer/profile', 'Hồ sơ cá nhân'],
] as const) {
  test(`catalog cart mutation leaves immediate navigation to ${destination} intact`, async ({
    page,
    customer,
    purchase,
  }) => {
    await page.goto('/login');
    await login(page, customer);
    await expect(page.getByRole('button', { name: 'Đăng xuất' })).toBeVisible();

    const source = `/products/${purchase.product.id}`;
    const productReloads = await interruptProductRefresh(
      page,
      source,
      destination,
    );
    await addProduct(page, purchase.product);
    // Exercise the document navigation from the incident, as when entering a URL.
    await page.goto(destination);
    await expect(page).toHaveURL(destination);
    await expect(
      page.getByRole('heading', { name: heading, level: 1, exact: true }),
    ).toBeVisible();
    await expectPersistedProduct(page, purchase.product.id);
    expect(productReloads).toEqual([]);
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
  await expect(email).toBeEnabled();
  await email.focus();
  await expect(email).toBeFocused();
  await expect(email).not.toHaveCSS('box-shadow', 'none');
  await page.keyboard.press('Tab');
  await expect(page.getByLabel('Mật khẩu', { exact: true })).toBeFocused();
});
