import type { DatabaseService } from '@e-commerce-platform/database';
import { PaymentReconciler } from './payment-reconciler';
import type { PaymentService } from './payment.service';

it('waits for in-flight reconciliation and stops visiting orders on shutdown', async () => {
  jest.useFakeTimers();
  try {
    const paymentDeadline = new Date(0);
    const database = {
      order: {
        findMany: jest.fn().mockResolvedValue([
          { id: 'first', paymentDeadline },
          { id: 'second', paymentDeadline },
        ]),
      },
    };
    let finishCurrentOrder: () => void = () => undefined;
    const currentOrder = new Promise<void>((resolve) => {
      finishCurrentOrder = resolve;
    });
    const payments = {
      reconcileOrder: jest.fn().mockReturnValue(currentOrder),
    };
    const worker = new PaymentReconciler(
      database as unknown as DatabaseService,
      payments as unknown as PaymentService,
    );

    worker.onModuleInit();
    await jest.advanceTimersByTimeAsync(5000);
    expect(payments.reconcileOrder).toHaveBeenCalledWith('first');

    const stopped = jest.fn();
    const shutdown = worker.onModuleDestroy().then(stopped);
    await Promise.resolve();
    expect(stopped).not.toHaveBeenCalled();

    finishCurrentOrder();
    await shutdown;
    await jest.advanceTimersByTimeAsync(10_000);
    expect(stopped).toHaveBeenCalledTimes(1);
    expect(payments.reconcileOrder).toHaveBeenCalledTimes(1);
    expect(database.order.findMany).toHaveBeenCalledTimes(1);
  } finally {
    jest.useRealTimers();
  }
});
