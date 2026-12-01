import { Injectable } from '@nestjs/common';
import type {
  Payment,
  Prisma,
  TransactionClient,
} from '@e-commerce-platform/database';
import { InventoryService } from '../inventory/inventory.service';
import { MockPaymentProvider } from './mock-payment.provider';
import { PaymentAttemptService } from './payment-attempt.service';
import { isActivePayment } from './payment-state';

@Injectable()
export class PaymentReservationService {
  constructor(
    private readonly inventory: InventoryService,
    private readonly attempts: PaymentAttemptService,
    private readonly provider: MockPaymentProvider,
  ) {}

  async expireOrder(
    order: Prisma.OrderGetPayload<{ include: { items: true } }>,
    payment: Payment,
    tx: TransactionClient,
  ) {
    if (isActivePayment(payment.status)) {
      await this.provider.expireSession(payment, tx);
      await this.attempts.transition(
        payment,
        'EXPIRED',
        'Payment session expired',
        tx,
      );
    }
    await tx.order.update({
      where: { id: order.id },
      data: { status: 'CANCELED', paymentStatus: 'EXPIRED' },
    });
    await tx.orderStatusHistory.create({
      data: {
        orderId: order.id,
        fromStatus: order.status,
        toStatus: 'CANCELED',
        note: 'Payment expired',
      },
    });
    await this.inventory.restoreStockForCanceledOrder(order, tx);
    await this.releaseVoucher(order.id, tx);
  }

  async cancelOrderPayment(orderId: string, tx: TransactionClient) {
    const payments = await tx.payment.findMany({
      where: { orderId, provider: { not: 'COD' } },
    });
    if (!payments.length) return;

    for (const payment of payments.filter((item) =>
      isActivePayment(item.status),
    )) {
      await this.attempts.transition(payment, 'CANCELED', 'Order canceled', tx);
      if (payment.provider === 'MOCK') {
        await this.provider.recordOutcome(payment, 'CANCELED', new Date(), tx);
      }
    }
    await this.releaseVoucher(orderId, tx);
    return tx.order.update({
      where: { id: orderId },
      data: { paymentStatus: 'CANCELED' },
    });
  }

  private async releaseVoucher(orderId: string, tx: TransactionClient) {
    await tx.voucherRedemption.updateMany({
      where: { orderId, releasedAt: null },
      data: { releasedAt: new Date() },
    });
  }
}
