import fc from 'fast-check';
import { VoucherService } from './voucher.service';
import type { VoucherRepository } from './voucher.repository';
const parameters = {
  seed: Number(process.env.FC_SEED ?? 20261201),
  numRuns: 200,
  ...(process.env.FC_PATH ? { path: process.env.FC_PATH } : {}),
};
function fixture(
  discountValue: number,
  maximumDiscountAmount: number,
  scope = 'ORDER',
) {
  const voucher = {
    id: 'v',
    code: 'SAVE',
    status: 'ACTIVE',
    scope,
    discountType: 'PERCENT',
    discountValue,
    maximumDiscountAmount,
    products: [{ productId: 'eligible' }],
    categories: [{ categoryId: 'eligible' }],
    startsAt: null,
    expiresAt: null,
    minimumOrderAmount: null,
    usageLimit: 5,
    perUserLimit: 2,
  };
  const repository = {
    findVoucherForCheckout: jest.fn().mockResolvedValue(voucher),
    countVoucherRedemptions: jest.fn().mockResolvedValue(0),
    countVoucherRedemptionsForUser: jest.fn().mockResolvedValue(0),
  };
  return {
    service: new VoucherService(repository as unknown as VoucherRepository),
    repository,
    voucher,
  };
}
it('percentage discounts stay within eligible value and the configured monetary cap', async () => {
  await fc.assert(
    fc.asyncProperty(
      fc.integer({ min: 1, max: 1000000 }),
      fc.integer({ min: 1, max: 100 }),
      fc.integer({ min: 1, max: 1000000 }),
      async (price, percent, cap) => {
        const { service } = fixture(percent, cap);
        const result = await service.validateVoucherForCheckout({
          userId: 'u',
          voucherCode: ' save ',
          subtotal: price,
          cartItems: [{ productId: 'eligible', quantity: 1, unitPrice: price }],
        });
        expect(result.discount).toBe(Math.min((price * percent) / 100, cap));
        expect(result.discount).toBeGreaterThan(0);
        expect(result.discount).toBeLessThanOrEqual(price);
        expect(result.voucherCode).toBe('SAVE');
      },
    ),
    parameters,
  );
});
it.each(['PRODUCT', 'CATEGORY'])(
  'excludes unrelated items from %s scope',
  async (scope) => {
    const { service } = fixture(50, 1000000, scope);
    const result = await service.validateVoucherForCheckout({
      userId: 'u',
      voucherCode: 'SAVE',
      subtotal: 1100,
      cartItems: [
        {
          productId: 'eligible',
          categoryId: 'eligible',
          quantity: 1,
          unitPrice: 100,
        },
        {
          productId: 'other',
          categoryId: 'other',
          quantity: 10,
          unitPrice: 100,
        },
      ],
    });
    expect(result).toMatchObject({ eligibleAmount: 100, discount: 50 });
  },
);
it('accepts the last available use and rejects global and per-user limits', async () => {
  const { service, repository } = fixture(10, 1000);
  const input = {
    userId: 'u',
    voucherCode: 'SAVE',
    subtotal: 100,
    cartItems: [{ productId: 'p', quantity: 1, unitPrice: 100 }],
  };
  repository.countVoucherRedemptions.mockResolvedValue(4);
  repository.countVoucherRedemptionsForUser.mockResolvedValue(1);
  await expect(
    service.validateVoucherForCheckout(input),
  ).resolves.toMatchObject({ discount: 10 });
  repository.countVoucherRedemptions.mockResolvedValue(5);
  await expect(service.validateVoucherForCheckout(input)).rejects.toThrow(
    'Voucher usage limit has been reached.',
  );
  repository.countVoucherRedemptions.mockResolvedValue(4);
  repository.countVoucherRedemptionsForUser.mockResolvedValue(2);
  await expect(service.validateVoucherForCheckout(input)).rejects.toThrow(
    'Voucher usage limit for this user has been reached.',
  );
});

it('accepts exact time and minimum-order boundaries and rejects the next expired instant', async () => {
  const now = new Date('2026-12-01T12:00:00.000Z');
  jest.useFakeTimers().setSystemTime(now);
  try {
    const { service, voucher } = fixture(10, 1000);
    Object.assign(voucher, {
      startsAt: now,
      expiresAt: now,
      minimumOrderAmount: 100,
    });
    const input = {
      userId: 'u',
      voucherCode: 'SAVE',
      subtotal: 100,
      cartItems: [{ productId: 'p', quantity: 1, unitPrice: 100 }],
    };
    await expect(
      service.validateVoucherForCheckout(input),
    ).resolves.toMatchObject({ discount: 10 });
    await expect(
      service.validateVoucherForCheckout({ ...input, subtotal: 99 }),
    ).rejects.toThrow('Minimum order amount for this voucher is 100.');
    jest.setSystemTime(new Date(now.getTime() + 1));
    await expect(service.validateVoucherForCheckout(input)).rejects.toThrow(
      'Voucher has expired.',
    );
  } finally {
    jest.useRealTimers();
  }
});
it('rejects absent vouchers and unrelated scoped items with explicit business errors', async () => {
  const { service, repository } = fixture(10, 1000, 'PRODUCT');
  const input = {
    userId: 'u',
    voucherCode: 'SAVE',
    subtotal: 100,
    cartItems: [{ productId: 'other', quantity: 1, unitPrice: 100 }],
  };
  await expect(service.validateVoucherForCheckout(input)).rejects.toThrow(
    'Voucher is not applicable to this cart.',
  );
  repository.findVoucherForCheckout.mockResolvedValue(null);
  await expect(service.validateVoucherForCheckout(input)).rejects.toThrow(
    'Voucher code is invalid.',
  );
});
