import React from 'react';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import CheckoutPageClient from '../src/components/commerce/checkout-page-client';
import CartPageClient from '../src/components/commerce/cart-page-client';
import {
  getCart,
  updateCartItemQuantity,
  removeCartItem,
  clearCart,
} from '../src/lib/commerce/cart';
import {
  validateCheckout,
  createOrder,
  applyVoucher,
} from '../src/lib/commerce/checkout';

const push = jest.fn();
jest.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));
jest.mock('../src/lib/commerce/cart', () => ({
  getCart: jest.fn(),
  updateCartItemQuantity: jest.fn(),
  removeCartItem: jest.fn(),
  clearCart: jest.fn(),
}));
jest.mock('../src/lib/commerce/checkout', () => ({
  validateCheckout: jest.fn(),
  createOrder: jest.fn(),
  applyVoucher: jest.fn(),
}));
const totals = {
  subtotal: 100000,
  discount: 0,
  shippingFee: 30000,
  total: 130000,
};
const cart = {
  id: 'cart',
  isEmpty: false,
  totals,
  items: [
    {
      id: 'item',
      productId: 'product',
      quantity: 1,
      unitPrice: 100000,
      totalPrice: 100000,
      product: { id: 'product', name: 'Test phone', sku: 'PHONE' },
    },
  ],
};
const summary = { ...totals, items: [] };
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}
async function readyCheckout() {
  render(<CheckoutPageClient mockPaymentEnabled />);
  await screen.findByRole('heading', { name: 'Thanh toán', exact: true });
  for (const [label, value] of [
    ['Người nhận', 'Test buyer'],
    ['Số điện thoại', '0901234567'],
    ['Địa chỉ', '1 Test Street'],
    ['Quận/huyện', 'Thu Duc'],
    ['Tỉnh/thành phố', 'HCM'],
  ]) {
    fireEvent.change(screen.getByLabelText(label, { exact: true }), {
      target: { value },
    });
  }
}
beforeEach(() => {
  jest.resetAllMocks();
  jest.mocked(getCart).mockResolvedValue(cart);
  jest.mocked(validateCheckout).mockResolvedValue(summary);
  jest
    .mocked(createOrder)
    .mockResolvedValue({ orderId: 'order', paymentProvider: 'COD' });
});

it('locks submission while validation is pending and creates exactly one order', async () => {
  const pending = deferred<typeof summary>();
  jest.mocked(validateCheckout).mockReturnValue(pending.promise);
  await readyCheckout();
  const submit = screen.getByRole('button', { name: 'Đặt hàng' });
  fireEvent.click(submit);
  fireEvent.click(submit);
  expect(submit).toHaveProperty('disabled', true);
  expect(validateCheckout).toHaveBeenCalledTimes(1);
  await act(async () => pending.resolve(summary));
  await waitFor(() =>
    expect(push).toHaveBeenCalledWith('/payment-result?orderId=order'),
  );
  expect(createOrder).toHaveBeenCalledTimes(1);
});

it('revalidates edited delivery even after a successful preview', async () => {
  await readyCheckout();
  fireEvent.click(screen.getByRole('button', { name: 'Kiểm tra đơn hàng' }));
  await screen.findByText('Thông tin đơn hàng đã được kiểm tra.');
  fireEvent.change(screen.getByLabelText('Người nhận', { exact: true }), {
    target: { value: ' ' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Đặt hàng' }));
  expect(await screen.findByText('Nhập tên người nhận.')).toBeTruthy();
  expect(createOrder).not.toHaveBeenCalled();
});

it('shows validation failures, preserves the cart and permits recovery', async () => {
  jest
    .mocked(validateCheckout)
    .mockRejectedValueOnce(new Error('Stock changed'));
  await readyCheckout();
  fireEvent.click(screen.getByRole('button', { name: 'Đặt hàng' }));
  expect(await screen.findByText('Stock changed')).toBeTruthy();
  expect(createOrder).not.toHaveBeenCalled();
  expect(screen.getByText('Test phone')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Đặt hàng' }));
  await waitFor(() => expect(createOrder).toHaveBeenCalledTimes(1));
});

it('reports an order API failure and allows a subsequent successful submit', async () => {
  jest
    .mocked(createOrder)
    .mockRejectedValueOnce(new Error('Service unavailable'));
  await readyCheckout();
  fireEvent.click(screen.getByRole('button', { name: 'Đặt hàng' }));
  expect(await screen.findByText('Service unavailable')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Đặt hàng' }));
  await waitFor(() =>
    expect(push).toHaveBeenCalledWith('/payment-result?orderId=order'),
  );
});

it('requires delivery and voucher fields before calling the voucher API', async () => {
  render(<CheckoutPageClient mockPaymentEnabled={false} />);
  await screen.findByRole('heading', { name: 'Thanh toán', exact: true });
  fireEvent.click(screen.getByRole('button', { name: 'Áp dụng mã ưu đãi' }));
  expect(screen.getByText('Nhập mã ưu đãi.')).toBeTruthy();
  expect(applyVoucher).not.toHaveBeenCalled();
  expect(screen.queryByText('Demo')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Đặt hàng' }));
  expect(screen.getByText('Nhập số điện thoại.')).toBeTruthy();
  expect(validateCheckout).not.toHaveBeenCalled();
});

it('renders checkout empty and initial API failure states', async () => {
  jest
    .mocked(getCart)
    .mockResolvedValueOnce({ ...cart, items: [], isEmpty: true });
  const view = render(<CheckoutPageClient mockPaymentEnabled={false} />);
  expect(
    await screen.findByText('Chưa có sản phẩm để thanh toán'),
  ).toBeTruthy();
  view.unmount();
  jest.mocked(getCart).mockRejectedValueOnce(new Error('API offline'));
  render(<CartPageClient />);
  expect(await screen.findByText('API offline')).toBeTruthy();
});

it('keeps the prior cart visible when quantity update fails and recovers on retry', async () => {
  jest
    .mocked(updateCartItemQuantity)
    .mockRejectedValueOnce(new Error('Not enough stock'))
    .mockResolvedValueOnce({
      ...cart,
      items: [{ ...cart.items[0], quantity: 2, totalPrice: 200000 }],
    });
  render(<CartPageClient />);
  await screen.findByText('Test phone');
  expect(screen.getByRole('button', { name: 'Giảm số lượng' })).toHaveProperty(
    'disabled',
    true,
  );
  fireEvent.click(screen.getByRole('button', { name: 'Tăng số lượng' }));
  expect(await screen.findByText('Not enough stock')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Tăng số lượng' }));
  await waitFor(() =>
    expect(screen.queryByText('Not enough stock')).toBeNull(),
  );
  expect(updateCartItemQuantity).toHaveBeenLastCalledWith('item', 2);
});

it('disables a pending remove and renders the committed empty cart', async () => {
  const pending = deferred<typeof cart>();
  jest.mocked(removeCartItem).mockReturnValueOnce(pending.promise);
  render(<CartPageClient />);
  await screen.findByText('Test phone');
  const remove = screen.getByRole('button', { name: 'Xóa sản phẩm' });
  fireEvent.click(remove);
  expect(remove).toHaveProperty('disabled', true);
  await act(async () => pending.resolve({ ...cart, items: [], isEmpty: true }));
  expect(await screen.findByText('Giỏ hàng đang trống')).toBeTruthy();
});

it('cancels a clear confirmation without API writes and reports a failed clear', async () => {
  const confirm = jest
    .spyOn(window, 'confirm')
    .mockReturnValueOnce(false)
    .mockReturnValueOnce(true);
  jest.mocked(clearCart).mockRejectedValue(new Error('Clear failed'));
  render(<CartPageClient />);
  await screen.findByText('Test phone');
  fireEvent.click(screen.getByRole('button', { name: 'Xóa giỏ hàng' }));
  expect(clearCart).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Xóa giỏ hàng' }));
  expect(await screen.findByText('Clear failed')).toBeTruthy();
  expect(screen.getByText('Test phone')).toBeTruthy();
  confirm.mockRestore();
});
