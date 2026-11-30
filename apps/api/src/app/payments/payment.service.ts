import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import {
  DatabaseService,
  type Payment,
  type Prisma,
  type TransactionClient,
  TransactionService,
} from '@e-commerce-platform/database';
import { MockPaymentProvider } from './mock-payment.provider';
import { PaymentAttemptService } from './payment-attempt.service';
import { PaymentReservationService } from './payment-reservation.service';
import { lockPaymentOrder } from './payment-order-lock';
import { isActivePayment, isRetryablePayment } from './payment-state';
import type { PaymentOutcome, ProviderPaymentEvent } from './payment-provider';

type PaymentOrder = Prisma.OrderGetPayload<{ include: { items: true } }>;

@Injectable()
export class PaymentService {
  constructor(
    private readonly database: DatabaseService,
    private readonly transactions: TransactionService,
    private readonly mock: MockPaymentProvider,
    private readonly attempts: PaymentAttemptService,
    private readonly reservations: PaymentReservationService,
  ) {}

  async getStatus(userId: string, paymentId: string) {
    const payment = await this.findOwnedPayment(userId, paymentId);
    const { order } = payment;
    const enabled = this.mock.enabled && payment.provider === 'MOCK';
    const orderPaymentPending =
      order.status === 'PENDING' &&
      !!order.paymentDeadline &&
      order.paymentStatus !== 'SUCCEEDED';
    const isLatestAttempt = order.payments[0]?.id === payment.id;
    const canAct =
      enabled &&
      isLatestAttempt &&
      orderPaymentPending &&
      !!order.paymentDeadline &&
      order.paymentDeadline.getTime() > Date.now();
    return {
      id: payment.id,
      orderId: order.id,
      orderNumber: order.orderNumber,
      orderPaymentStatus: order.paymentStatus,
      orderPaymentPending,
      status: payment.status,
      isLatestAttempt,
      provider: payment.provider,
      amount: payment.amount.toFixed(2),
      currency: payment.currency,
      expiresAt: payment.expiresAt,
      paymentUrl:
        canAct && payment.status === 'PENDING'
          ? this.mock.redirectUrl(payment)
          : null,
      canRetry: canAct && isRetryablePayment(payment.status),
    };
  }

  async create(userId: string, orderId: string, retryOf?: string) {
    this.mock.assertEnabled();
    return this.transactions.run(async (tx) => {
      await lockPaymentOrder(tx, orderId);
      const order = await this.getOrder(orderId, tx);
      if (order.userId !== userId || !order.paymentDeadline) {
        throw new NotFoundException('Online order not found');
      }
      const previous = await this.latestAttempt(order.id, tx);
      if (
        !previous ||
        order.status !== 'PENDING' ||
        order.paymentStatus === 'SUCCEEDED' ||
        order.paymentDeadline.getTime() <= Date.now()
      ) {
        throw new UnprocessableEntityException(
          'This order cannot start a payment attempt',
        );
      }
      if (isActivePayment(previous.status)) {
        return {
          payment: previous,
          paymentUrl: this.mock.redirectUrl(previous),
        };
      }
      if (!isRetryablePayment(previous.status)) {
        throw new UnprocessableEntityException(
          'This payment cannot be retried',
        );
      }

      if (!retryOf) {
        throw new UnprocessableEntityException(
          'Retry requires the previous payment ID',
        );
      }
      if (retryOf !== previous.id) {
        throw new ConflictException('The payment attempt has already changed');
      }

      const result = await this.attempts.create(
        order,
        order.paymentDeadline,
        (previous.attempt ?? 0) + 1,
        tx,
      );
      await tx.order.update({
        where: { id: order.id },
        data: { paymentStatus: 'PENDING' },
      });
      return result;
    });
  }

  async simulate(userId: string, paymentId: string, outcome: PaymentOutcome) {
    this.mock.assertEnabled();
    const owned = await this.findOwnedPayment(userId, paymentId);
    if (owned.provider !== 'MOCK')
      throw new NotFoundException('Mock session not found');

    // Commit provider state before delivery so a missed IPN can be recovered.
    const providerEvent = await this.transactions.run(async (tx) => {
      await lockPaymentOrder(tx, owned.orderId);
      const order = await this.getOrder(owned.orderId, tx);
      const payment = await this.latestAttempt(order.id, tx);
      if (
        !payment ||
        payment.id !== paymentId ||
        order.status !== 'PENDING' ||
        !isActivePayment(payment.status) ||
        !order.paymentDeadline
      )
        return null;

      const now = new Date();
      const state = now >= order.paymentDeadline ? 'EXPIRED' : outcome;
      const result = await this.mock.recordOutcome(payment, state, now, tx);
      if (result && payment.status === 'PENDING') {
        await this.attempts.transition(
          payment,
          'PROCESSING',
          'Provider result received',
          tx,
        );
        await tx.order.update({
          where: { id: order.id },
          data: { paymentStatus: 'PROCESSING' },
        });
      }
      return result;
    });
    if (providerEvent) {
      const signed = this.mock.signedEvent(providerEvent);
      await this.webhook(signed.body, signed.signature, signed.timestamp);
    }
    return this.getStatus(userId, paymentId);
  }

  async webhook(body: Buffer, signature: string, timestamp: string) {
    const event = this.mock.verifyEvent(body, signature, timestamp);
    const matched = await this.database.payment.findUnique({
      where: {
        provider_externalPaymentId: {
          provider: 'MOCK',
          externalPaymentId: event.reference,
        },
      },
      select: { orderId: true, id: true },
    });
    if (!matched) throw new BadRequestException('Unknown payment reference');

    return this.transactions.run(async (tx) => {
      await lockPaymentOrder(tx, matched.orderId);
      const order = await this.getOrder(matched.orderId, tx);
      const payment = await tx.payment.findUniqueOrThrow({
        where: { id: matched.id },
      });
      return this.applyEvent(order, payment, event, tx);
    });
  }

  async reconcileOrder(orderId: string) {
    return this.transactions.run(async (tx) => {
      await lockPaymentOrder(tx, orderId);
      const order = await this.getOrder(orderId, tx);
      if (
        order.status !== 'PENDING' ||
        !order.paymentDeadline ||
        order.paymentStatus === 'SUCCEEDED'
      )
        return;

      const payment = await this.latestAttempt(order.id, tx);
      if (!payment) return;
      if (isActivePayment(payment.status)) {
        const result = await this.mock.queryStatus(payment, tx);
        if (result) {
          const accepted = await this.applyEvent(order, payment, result, tx);
          if (
            accepted.result === 'processed' &&
            (result.outcome === 'SUCCEEDED' || result.outcome === 'EXPIRED')
          )
            return;
        }
      }
      if (order.paymentDeadline.getTime() <= Date.now()) {
        // Reload in case a failure or cancellation was applied above.
        const current = await this.latestAttempt(order.id, tx);
        if (current) await this.reservations.expireOrder(order, current, tx);
      }
    });
  }

  private async applyEvent(
    order: PaymentOrder,
    payment: Payment,
    event: ProviderPaymentEvent,
    tx: TransactionClient,
  ) {
    if (
      payment.amount.toFixed(2) !== event.amount ||
      payment.currency !== event.currency ||
      payment.externalPaymentId !== event.reference ||
      Date.parse(event.occurredAt) < payment.createdAt.getTime()
    ) {
      throw new BadRequestException('Event does not match payment terms');
    }
    const inserted = await tx.paymentWebhookEvent.createMany({
      data: {
        paymentId: payment.id,
        provider: 'mock',
        externalEventId: event.id,
        eventType: event.outcome,
        payload: { ...event },
      },
      skipDuplicates: true,
    });
    if (!inserted.count) {
      const receipt = await tx.paymentWebhookEvent.findUniqueOrThrow({
        where: { externalEventId: event.id },
      });
      const stored = receipt.payload as unknown as ProviderPaymentEvent;
      if (
        receipt.paymentId !== payment.id ||
        stored.outcome !== event.outcome ||
        stored.occurredAt !== event.occurredAt
      ) {
        throw new ConflictException(
          'Payment event identifier has already been used',
        );
      }
      return { result: 'duplicate' };
    }

    const applicable =
      order.status === 'PENDING' &&
      order.paymentStatus !== 'SUCCEEDED' &&
      isActivePayment(payment.status) &&
      !!payment.expiresAt &&
      (event.outcome === 'EXPIRED' ||
        Date.parse(event.occurredAt) < payment.expiresAt.getTime());
    if (applicable) {
      await this.applyOutcome(order, payment, event, tx);
    }
    await tx.paymentWebhookEvent.update({
      where: { externalEventId: event.id },
      data: {
        processingStatus: applicable ? 'PROCESSED' : 'IGNORED',
        processedAt: new Date(),
      },
    });
    return { result: applicable ? 'processed' : 'ignored' };
  }

  private async applyOutcome(
    order: PaymentOrder,
    payment: Payment,
    event: ProviderPaymentEvent,
    tx: TransactionClient,
  ) {
    if (event.outcome === 'EXPIRED') {
      await this.reservations.expireOrder(order, payment, tx);
      return;
    }
    await this.attempts.transition(
      payment,
      event.outcome,
      'Verified provider outcome',
      tx,
    );
    if (event.outcome === 'SUCCEEDED') {
      await tx.paymentTransaction.create({
        data: {
          paymentId: payment.id,
          externalTransactionId: event.reference,
          transactionType: 'CHARGE',
          status: 'SUCCEEDED',
          amount: payment.amount,
        },
      });
    }
    await tx.order.update({
      where: { id: order.id },
      data: { paymentStatus: event.outcome },
    });
  }

  private async findOwnedPayment(userId: string, paymentId: string) {
    const payment = await this.database.payment.findFirst({
      where: { id: paymentId, order: { userId } },
      include: {
        order: {
          include: {
            payments: {
              where: { provider: 'MOCK' },
              orderBy: { attempt: 'desc' },
              take: 1,
              select: { id: true },
            },
          },
        },
      },
    });
    if (!payment) throw new NotFoundException('Payment not found');
    return payment;
  }

  private latestAttempt(orderId: string, tx: TransactionClient) {
    return tx.payment.findFirst({
      where: { orderId, provider: 'MOCK' },
      orderBy: { attempt: 'desc' },
    });
  }

  private async getOrder(orderId: string, tx: TransactionClient) {
    const order = await tx.order.findUnique({
      where: { id: orderId },
      include: { items: true },
    });
    if (!order) throw new NotFoundException('Order not found');
    return order;
  }
}
