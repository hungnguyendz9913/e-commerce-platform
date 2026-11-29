import { Injectable } from '@nestjs/common';
import type {
  Order,
  Payment,
  TransactionClient,
} from '@e-commerce-platform/database';
import { MockPaymentProvider } from './mock-payment.provider';
import type { PaymentProvider } from './payment-provider';

@Injectable()
export class PaymentAttemptService {
  private readonly provider: PaymentProvider;

  constructor(mock: MockPaymentProvider) {
    this.provider = mock;
  }

  async create(
    order: Pick<Order, 'id' | 'totalAmount'>,
    expiresAt: Date,
    attempt: number,
    tx: TransactionClient,
  ) {
    const payment = await tx.payment.create({
      data: {
        orderId: order.id,
        provider: 'MOCK',
        method: 'WALLET',
        amount: order.totalAmount,
        currency: 'VND',
        externalPaymentId: this.provider.createReference(),
        attempt,
        expiresAt,
        history: { create: { toStatus: 'PENDING', reason: 'Attempt created' } },
      },
    });
    await this.provider.createSession(payment, tx);

    return { payment, paymentUrl: this.provider.redirectUrl(payment) };
  }

  async transition(
    payment: Payment,
    status: Payment['status'],
    reason: string,
    tx: TransactionClient,
  ) {
    return tx.payment.update({
      where: { id: payment.id },
      data: {
        status,
        history: {
          create: { fromStatus: payment.status, toStatus: status, reason },
        },
      },
    });
  }
}
