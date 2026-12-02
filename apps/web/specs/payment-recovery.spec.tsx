import React from 'react';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import PaymentSessionClient from '../src/components/commerce/payment-session-client';
const router = { push: jest.fn(), replace: jest.fn() };
jest.mock('next/navigation', () => ({ useRouter: () => router }));
const payment = {
  id: 'payment',
  orderId: 'order',
  orderNumber: 'ORD-TEST',
  status: 'FAILED',
  orderPaymentStatus: 'FAILED',
  orderPaymentPending: false,
  isLatestAttempt: true,
  canRetry: true,
  paymentUrl: null,
  amount: '50000',
  expiresAt: null,
};
const response = (data: unknown, status = 200) => ({
  ok: status < 400,
  status,
  json: async () => data,
});
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}
beforeEach(() => {
  jest.resetAllMocks();
  global.fetch = jest.fn();
});
afterEach(() => jest.useRealTimers());
it('sends one retry and keeps it disabled until the new attempt is created', async () => {
  const pending = deferred<ReturnType<typeof response>>();
  jest
    .mocked(fetch)
    .mockResolvedValueOnce(response(payment) as Response)
    .mockReturnValueOnce(pending.promise as Promise<Response>);
  render(<PaymentSessionClient paymentId="payment" />);
  const retry = await screen.findByRole('button', {
    name: 'Thử thanh toán lại',
  });
  fireEvent.click(retry);
  fireEvent.click(retry);
  expect(retry).toHaveProperty('disabled', true);
  await act(async () =>
    pending.resolve(response({ paymentUrl: '/payment/mock/next' })),
  );
  await waitFor(() =>
    expect(router.push).toHaveBeenCalledWith('/payment/mock/next'),
  );
  expect(fetch).toHaveBeenCalledTimes(2);
  expect(fetch).toHaveBeenLastCalledWith(
    '/api/payments/create',
    expect.objectContaining({
      method: 'POST',
      body: JSON.stringify({ orderId: 'order', retryOf: 'payment' }),
    }),
  );
});
it('locks all simulator outcomes while one outcome is being delivered', async () => {
  const pending = deferred<ReturnType<typeof response>>();
  jest
    .mocked(fetch)
    .mockResolvedValueOnce(
      response({
        ...payment,
        status: 'PENDING',
        canRetry: false,
        paymentUrl: '/payment/mock/payment',
      }) as Response,
    )
    .mockReturnValueOnce(pending.promise as Promise<Response>);
  render(<PaymentSessionClient paymentId="payment" gateway />);
  fireEvent.click(
    await screen.findByRole('button', { name: 'Mô phỏng thành công' }),
  );
  for (const button of screen.getAllByRole('button'))
    expect(button).toHaveProperty('disabled', true);
  await act(async () => pending.resolve(response({})));
  await waitFor(() =>
    expect(router.push).toHaveBeenCalledWith(
      '/payment-result?paymentId=payment',
    ),
  );
  expect(fetch).toHaveBeenCalledTimes(2);
});
it('stops automatic status requests after session expiration', async () => {
  jest.useFakeTimers();
  jest
    .mocked(fetch)
    .mockResolvedValue(
      response({ message: 'Session expired' }, 401) as Response,
    );
  render(<PaymentSessionClient paymentId="payment" />);
  await act(async () => undefined);
  expect(screen.getByRole('alert').textContent).toBe('Session expired');
  await act(async () => jest.advanceTimersByTimeAsync(10000));
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(
    screen.queryByRole('button', { name: 'Thử thanh toán lại' }),
  ).toBeNull();
});
it('recovers an API timeout through bounded polling without a duplicate mutation', async () => {
  jest.useFakeTimers();
  jest
    .mocked(fetch)
    .mockRejectedValueOnce(new DOMException('Timed out', 'AbortError'))
    .mockResolvedValueOnce(
      response({
        ...payment,
        status: 'SUCCEEDED',
        orderPaymentStatus: 'SUCCEEDED',
        canRetry: false,
      }) as Response,
    );
  render(<PaymentSessionClient paymentId="payment" />);
  await act(async () => undefined);
  expect(screen.getByRole('alert').textContent).toContain('Không thể kết nối');
  await act(async () => jest.advanceTimersByTimeAsync(3000));
  expect(
    screen.getByRole('heading', { name: 'Thanh toán thành công' }),
  ).toBeTruthy();
  expect(screen.queryByRole('alert')).toBeNull();
  expect(fetch).toHaveBeenCalledTimes(2);
  expect(jest.mocked(fetch).mock.calls.every(([, init]) => !init?.method)).toBe(
    true,
  );
});
it('recovers an unexpected non-JSON success response on the next status check', async () => {
  jest.useFakeTimers();
  jest
    .mocked(fetch)
    .mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => {
        throw new SyntaxError('Invalid response JSON');
      },
    } as Response)
    .mockResolvedValueOnce(
      response({
        ...payment,
        status: 'EXPIRED',
        orderPaymentStatus: 'EXPIRED',
        canRetry: false,
      }) as Response,
    );
  render(<PaymentSessionClient paymentId="payment" />);
  await act(async () => undefined);
  expect(screen.getByRole('alert').textContent).toBe('Invalid response JSON');
  await act(async () => jest.advanceTimersByTimeAsync(3000));
  expect(
    screen.getByRole('heading', { name: 'Thanh toán đã hết hạn' }),
  ).toBeTruthy();
  expect(fetch).toHaveBeenCalledTimes(2);
});
