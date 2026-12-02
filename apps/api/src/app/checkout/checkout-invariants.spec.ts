import fc from 'fast-check';
import { UnprocessableEntityException } from '@nestjs/common';
import { CheckoutTotalsService } from './checkout-totals.service';
import { CheckoutCartValidator } from './checkout-cart.validator';
import { SHIPPING_FEE, type CartItem } from './checkout.types';
import type { VoucherService } from '../vouchers/voucher.service';

const parameters = {
  seed: Number(process.env.FC_SEED ?? 20261201),
  numRuns: 200,
  ...(process.env.FC_PATH ? { path: process.env.FC_PATH } : {}),
};
const line = fc.record({
  price: fc.integer({ min: 1, max: 10_000_000 }),
  quantity: fc.integer({ min: 1, max: 100 }),
});
function item(
  price: number,
  quantity: number,
  stock = quantity,
  reserved = 0,
): CartItem {
  return {
    productId: 'p',
    quantity,
    product: {
      name: 'Phone',
      sku: 'PHONE',
      price,
      categoryId: 'c',
      status: 'ACTIVE',
      approvalStatus: 'APPROVED',
      inventoryItem: { stockQuantity: stock, reservedQuantity: reserved },
    },
  } as unknown as CartItem;
}
it('conserves checkout amounts and item snapshots under item permutation', async () => {
  const vouchers = { validateVoucherForCheckout: jest.fn() };
  const service = new CheckoutTotalsService(
    vouchers as unknown as VoucherService,
  );
  await fc.assert(
    fc.asyncProperty(
      fc.array(line, { minLength: 1, maxLength: 15 }),
      async (lines) => {
        const items = lines.map(({ price, quantity }) => item(price, quantity));
        const result = await service.buildCheckoutSummary('buyer', items);
        const reversed = await service.buildCheckoutSummary(
          'buyer',
          [...items].reverse(),
        );
        expect(result.subtotal).toBe(
          lines.reduce((sum, value) => sum + value.price * value.quantity, 0),
        );
        expect(result.total).toBe(result.subtotal + SHIPPING_FEE);
        expect(result.discount).toBe(0);
        expect(result.items.map((value) => value.totalPrice)).toEqual(
          lines.map((value) => value.price * value.quantity),
        );
        expect(reversed.total).toBe(result.total);
      },
    ),
    parameters,
  );
  expect(vouchers.validateVoucherForCheckout).not.toHaveBeenCalled();
});
it('passes voucher eligibility context and subtracts the approved discount exactly once', async () => {
  const vouchers = {
    validateVoucherForCheckout: jest
      .fn()
      .mockResolvedValue({ discount: 100, voucherCode: 'SAVE' }),
  };
  const service = new CheckoutTotalsService(
    vouchers as unknown as VoucherService,
  );
  const result = await service.buildCheckoutSummary(
    'buyer',
    [item(500, 2)],
    'SAVE',
  );
  expect(result).toMatchObject({
    subtotal: 1000,
    discount: 100,
    shippingFee: SHIPPING_FEE,
    total: 30900,
  });
  expect(vouchers.validateVoucherForCheckout).toHaveBeenCalledWith({
    userId: 'buyer',
    voucherCode: 'SAVE',
    subtotal: 1000,
    cartItems: [
      { productId: 'p', categoryId: 'c', quantity: 2, unitPrice: 500 },
    ],
    client: undefined,
  });
});
it('accepts precisely available stock and rejects the next unit with reservations', () => {
  const validator = new CheckoutCartValidator();
  fc.assert(
    fc.property(
      fc.integer({ min: 1, max: 10000 }),
      fc.integer({ min: 0, max: 10000 }),
      (available, reserved) => {
        expect(() =>
          validator.assertCartItemsValid([
            item(100, available, available + reserved, reserved),
          ]),
        ).not.toThrow();
        expect(() =>
          validator.assertCartItemsValid([
            item(100, available + 1, available + reserved, reserved),
          ]),
        ).toThrow(UnprocessableEntityException);
      },
    ),
    parameters,
  );
});
it.each(['INACTIVE', 'DRAFT'])(
  'rejects unavailable product %s without allowing a checkout',
  (status) => {
    const invalid = item(1, 1);
    invalid.product.status = status as CartItem['product']['status'];
    expect(() =>
      new CheckoutCartValidator().assertCartItemsValid([invalid]),
    ).toThrow('no longer available');
  },
);
it('rejects missing inventory, unapproved products and empty carts', () => {
  const validator = new CheckoutCartValidator();
  const invalid = item(1, 1);
  invalid.product.inventoryItem = null;
  expect(() => validator.assertCartItemsValid([invalid])).toThrow(
    'Inventory not found',
  );
  invalid.product.approvalStatus = 'PENDING';
  expect(() => validator.assertCartItemsValid([invalid])).toThrow(
    'no longer available',
  );
  expect(() => validator.assertCartNotEmpty(null)).toThrow(
    UnprocessableEntityException,
  );
  expect(() => validator.assertCartNotEmpty({ items: [] } as never)).toThrow(
    UnprocessableEntityException,
  );
});
