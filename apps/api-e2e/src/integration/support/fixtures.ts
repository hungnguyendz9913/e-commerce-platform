import { ValidationPipe, type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { type CheckoutDto } from '@e-commerce-platform/api-contracts';
import { DatabaseService, type Prisma } from '@e-commerce-platform/database';
import { Roles } from '@e-commerce-platform/types';
import {
  expect,
  request,
  test as base,
  type APIRequestContext,
  type APIResponse,
} from '@playwright/test';
import {
  assertTestDatabaseIdentity,
  databaseIdentityQuery,
  getTestDatabaseTarget,
  type DatabaseIdentity,
} from './database-target';
// eslint-disable-next-line @nx/enforce-module-boundaries
import { AppModule } from '../../../../api/src/app/app.module';
// eslint-disable-next-line @nx/enforce-module-boundaries
import { PasswordResetDeliveryService } from '../../../../api/src/app/auth/services/password-reset-delivery.service';

export { expect };

export const TEST_PASSWORD = 'Integration-Test123!';

export const checkoutPayload = {
  deliveryInfo: {
    recipientName: 'Integration Customer',
    recipientPhone: '0901234567',
    shippingAddress: '1 Test Street, Ho Chi Minh City',
  },
  paymentProvider: 'COD',
} satisfies Omit<CheckoutDto, 'paymentProvider'> & { paymentProvider: 'COD' };

type ResetMessage = { email: string; token: string };
type TestAccount = {
  id: string;
  email: string;
  password: string;
  api: APIRequestContext;
  accessToken: string;
  refreshToken: string;
};

type ProductOptions = {
  stock?: number;
  price?: number;
  categoryId?: string;
  approvalStatus?: Prisma.ProductUncheckedCreateInput['approvalStatus'];
};

function seedProduct(
  db: DatabaseService,
  label: string,
  options: ProductOptions = {},
) {
  const {
    stock = 5,
    price = 100_000,
    categoryId,
    approvalStatus = 'APPROVED',
  } = options;

  return db.product.create({
    data: {
      name: label,
      sku: `TEST-${slugify(label).toUpperCase()}`,
      slug: slugify(label),
      price,
      approvalStatus,
      category: categoryId
        ? { connect: { id: categoryId } }
        : {
            connectOrCreate: {
              where: { slug: 'integration-catalog' },
              create: {
                name: 'Integration Catalog',
                slug: 'integration-catalog',
              },
            },
          },
      inventoryItem: { create: { stockQuantity: stock } },
    },
    include: { inventoryItem: true },
  });
}

function seedVoucher(
  db: DatabaseService,
  code: string,
  overrides: Partial<Omit<Prisma.VoucherUncheckedCreateInput, 'code'>> = {},
) {
  return db.voucher.create({
    data: {
      discountType: 'FIXED_AMOUNT',
      discountValue: 10_000,
      ...overrides,
      code,
    },
  });
}

function slugify(label: string) {
  return label.toLowerCase().replace(/[^a-z0-9]+/g, '-');
}

export async function expectStatus(response: APIResponse, status: number) {
  expect(response.status(), `${response.url()} expected HTTP ${status}`).toBe(
    status,
  );
}

export async function addToCart(
  api: APIRequestContext,
  productId: string,
  quantity = 1,
) {
  const response = await api.post('/api/cart/items', {
    data: { productId, quantity },
  });
  await expectStatus(response, 201);
  return (await response.json()) as {
    id: string;
    cartId: string;
    productId: string;
    quantity: number;
    unitPriceSnapshot: string;
  };
}

async function resetDatabase(db: DatabaseService) {
  const identity = await db.$queryRawUnsafe<DatabaseIdentity[]>(
    databaseIdentityQuery,
  );
  assertTestDatabaseIdentity(identity[0]);

  // List owned application tables explicitly. A new dependency fails the reset instead of extending it.
  await db.$executeRaw`
    TRUNCATE TABLE
      public.audit_logs, public.payment_webhook_events, public.payment_transactions,
      public.payment_status_histories, public.mock_payment_sessions, public.payments,
      public.order_status_histories, public.order_items,
      public.voucher_redemptions, public.orders, public.voucher_products,
      public.voucher_categories, public.vouchers, public.cart_items, public.carts,
      public.inventory_movements, public.inventory_items, public.product_images,
      public.products, public.categories, public.addresses, public.sessions,
      public.user_roles, public.roles, public.users
  `;
}

type IntegrationFixtures = {
  app: INestApplication;
  db: DatabaseService;
  guest: APIRequestContext;
  resetMessages: ResetMessage[];
  account: (label: string, role?: 'customer' | 'admin') => Promise<TestAccount>;
  product: (
    label: string,
    options?: ProductOptions,
  ) => ReturnType<typeof seedProduct>;
  voucher: (
    code: string,
    overrides?: Partial<Omit<Prisma.VoucherUncheckedCreateInput, 'code'>>,
  ) => ReturnType<typeof seedVoucher>;
};

export const test = base.extend<IntegrationFixtures>({
  // Playwright fixture functions require destructuring the fixture dependencies.
  // eslint-disable-next-line no-empty-pattern
  resetMessages: async ({}, use) => {
    await use([]);
  },

  app: async ({ resetMessages }, use) => {
    const { connectionString } = getTestDatabaseTarget();
    if (
      process.env.NODE_ENV !== 'test' ||
      process.env.DATABASE_URL !== connectionString
    ) {
      throw new Error(
        'Start the integration suite with its dedicated Playwright configuration.',
      );
    }

    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PasswordResetDeliveryService)
      .useValue({
        async sendPasswordReset(email: string, token: string) {
          resetMessages.push({ email, token });
        },
      } satisfies PasswordResetDeliveryService)
      .compile();

    const app = module.createNestApplication({
      rawBody: true,
      logger: process.env.SHOPVN_TEST_API_ERRORS === '1' ? ['error'] : false,
    });
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    app.setGlobalPrefix('api');

    try {
      await app.listen(0, '127.0.0.1');
      const db = app.get(DatabaseService);
      await resetDatabase(db);
      try {
        await use(app);
      } finally {
        await resetDatabase(db);
      }
    } finally {
      await app.close();
    }
  },

  db: async ({ app }, use) => {
    await use(app.get(DatabaseService));
  },

  guest: async ({ app }, use) => {
    const guest = await request.newContext({ baseURL: await app.getUrl() });
    try {
      await use(guest);
    } finally {
      await guest.dispose();
    }
  },

  account: async ({ guest, app, db }, use) => {
    const contexts: APIRequestContext[] = [];
    try {
      await use(async (label, role = 'customer') => {
        const email = `${slugify(label)}@example.com`;
        const registered = await guest.post('/api/auth/register', {
          data: {
            email,
            fullName: label,
            password: TEST_PASSWORD,
            confirmPassword: TEST_PASSWORD,
          },
        });
        await expectStatus(registered, 201);
        const {
          data: { id },
        } = (await registered.json()) as {
          data: { id: string };
        };

        if (role === 'admin') {
          const { id: roleId } = await db.role.upsert({
            where: { name: Roles.ADMIN },
            create: { name: Roles.ADMIN },
            update: {},
          });
          await db.userRole.updateMany({
            where: { userId: id },
            data: { roleId },
          });
        }

        const login = await guest.post('/api/auth/login', {
          data: { email, password: TEST_PASSWORD },
        });
        await expectStatus(login, 201);
        const {
          data: { accessToken, refreshToken },
        } = (await login.json()) as {
          data: { accessToken: string; refreshToken: string };
        };
        const api = await request.newContext({
          baseURL: await app.getUrl(),
          extraHTTPHeaders: { Authorization: `Bearer ${accessToken}` },
        });
        contexts.push(api);
        return {
          id,
          email,
          password: TEST_PASSWORD,
          api,
          accessToken,
          refreshToken,
        };
      });
    } finally {
      await Promise.all(contexts.map((context) => context.dispose()));
    }
  },

  product: async ({ db }, use) => {
    await use((label, options) => seedProduct(db, label, options));
  },

  voucher: async ({ db }, use) => {
    await use((code, overrides) => seedVoucher(db, code, overrides));
  },
});
