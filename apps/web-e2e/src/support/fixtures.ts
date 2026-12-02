import { randomUUID } from 'node:crypto';
import { expect, test as base } from '@playwright/test';
import type { APIRequestContext, APIResponse, Page } from '@playwright/test';
import { observeNavigation, type NavigationObservation } from './navigation';

interface Account {
  email: string;
  password: string;
}

interface Customer extends Account {
  fullName: string;
}

interface ProductInput {
  name: string;
  sku: string;
  slug: string;
  description: string;
  price: number;
  categoryId: string;
}

interface Product extends ProductInput {
  id: string;
}

interface Purchase {
  id: string;
  orderNumber: string;
  product: Product;
}

export const smokeProduct = {
  id: '5eecae28-0bb9-4d9b-9b59-b43f8d4a6032',
  name: 'ShopVN Smoke Product',
};

export const adminAccount: Account = {
  email: 'browser-admin@example.test',
  password: 'BrowserFixture123!',
};

export const catalogCategory = {
  id: '8269ac43-551b-49b2-8f43-f9139311d6fb',
  name: 'Smoke Subcategory',
  parentName: 'Smoke Category',
};

export const delivery = {
  recipientName: 'ShopVN Test Buyer',
  recipientPhone: '0901234567',
  street: '12 Đường Số 4',
  district: 'Thủ Đức',
  city: 'Hồ Chí Minh',
};

export const productStock = 6;
export const voucherCode = 'BROWSER5000';

export const vnd = (amount: number) =>
  new Intl.NumberFormat('vi-VN', {
    style: 'currency',
    currency: 'VND',
    maximumFractionDigits: 0,
  }).format(amount);

function requireLocalFixtureTarget(baseURL: string | undefined) {
  const hostname = baseURL && new URL(baseURL).hostname;
  if (!hostname || !['localhost', '127.0.0.1', '[::1]'].includes(hostname)) {
    throw new Error(
      'Mutating browser tests require a disposable ShopVN stack on loopback.',
    );
  }
}

export async function login(page: Page, account: Account) {
  await page.getByLabel('Email', { exact: true }).fill(account.email);
  await page.getByLabel('Mật khẩu', { exact: true }).fill(account.password);
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
}

export async function selectCatalogCategory(page: Page, name: string) {
  const toggle = page.getByRole('button', { name: 'Lọc', exact: true });
  // Choose the layout from the configured viewport, then wait for its control.
  // isVisible() can observe an intermediate streamed page before filters mount.
  if ((page.viewportSize()?.width ?? 1280) < 768) {
    await expect(toggle).toBeVisible();
    await toggle.click();
    await page
      .locator('#mobile-catalog-filters')
      .getByRole('link', { name, exact: true })
      .click();
    return;
  }
  await page
    .getByRole('complementary')
    .getByRole('link', { name, exact: true })
    .click();
}

async function sessionHeaders(
  request: APIRequestContext,
  { email, password }: Account,
) {
  const response = await request.post('/api/auth/login', {
    data: { email, password },
  });
  await expect(response).toBeOK();

  // The fixture HTTP client can use the production Secure cookies on loopback.
  const sessionCookies = response
    .headersArray()
    .filter(({ name }) => name.toLowerCase() === 'set-cookie')
    .map(({ value }) => value.split(';', 1)[0]);
  expect(sessionCookies).toHaveLength(2);
  return { cookie: sessionCookies.join('; ') };
}

async function successfulJson<T>(response: APIResponse): Promise<T> {
  await expect(response).toBeOK();
  return response.json() as Promise<T>;
}

export const test = base.extend<{
  navigationDiagnostics: NavigationObservation;
  customer: Customer;
  productInput: ProductInput;
  product: Product;
  purchase: Purchase;
}>({
  navigationDiagnostics: [
    async ({ page }, use, testInfo) => {
      const observation = observeNavigation(page);
      try {
        await use(observation);
      } finally {
        try {
          if (testInfo.status !== testInfo.expectedStatus) {
            await testInfo.attach('navigation-state', {
              body: JSON.stringify(await observation.snapshot(), null, 2),
              contentType: 'application/json',
            });
          }
        } finally {
          observation.stop();
        }
      }
    },
    { auto: true },
  ],
  customer: async ({ baseURL, browserName }, use) => {
    requireLocalFixtureTarget(baseURL);
    await use({
      email: `browser-${browserName}-${randomUUID()}@example.test`,
      password: 'BrowserCustomer123!',
      fullName: delivery.recipientName,
    });
  },

  productInput: async ({ baseURL, browserName }, use) => {
    requireLocalFixtureTarget(baseURL);
    const suffix = `${browserName}-${randomUUID().slice(0, 12)}`;
    await use({
      name: `ShopVN Browser Product ${suffix}`,
      sku: `BROWSER-${suffix}`,
      slug: `shopvn-browser-product-${suffix}`,
      description: 'Sản phẩm cho quy trình mua hàng kiểm thử',
      price: 42000,
      categoryId: catalogCategory.id,
    });
  },

  product: async ({ request, productInput }, use) => {
    const headers = await sessionHeaders(request, adminAccount);
    const response = await request.post('/api/admin/products', {
      headers,
      data: {
        ...productInput,
        approvalStatus: 'APPROVED',
        inventory: { stockQuantity: productStock },
      },
    });
    const { data } = await successfulJson<{ data: Product }>(response);
    await use({ ...productInput, id: data.id });
  },

  purchase: async ({ request, customer, product }, use) => {
    const registration = await request.post('/api/auth/register', {
      data: { ...customer, confirmPassword: customer.password },
    });
    await expect(registration).toBeOK();

    const headers = await sessionHeaders(request, customer);
    const cart = await request.post('/api/cart/items', {
      headers,
      data: { productId: product.id, quantity: 1 },
    });
    await expect(cart).toBeOK();

    const checkout = await request.post('/api/checkout', {
      headers,
      data: {
        deliveryInfo: {
          recipientName: delivery.recipientName,
          recipientPhone: delivery.recipientPhone,
          shippingAddress: [
            delivery.street,
            delivery.district,
            delivery.city,
          ].join(', '),
        },
        paymentProvider: 'COD',
      },
    });
    const { order } = await successfulJson<{
      order: Pick<Purchase, 'id' | 'orderNumber'>;
    }>(checkout);
    await use({ ...order, product });
  },
});

export { expect };
