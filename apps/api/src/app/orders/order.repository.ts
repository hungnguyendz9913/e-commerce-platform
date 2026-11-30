import {
  DatabaseService,
  TransactionClient,
  DbClient,
  Prisma,
} from '@e-commerce-platform/database';
import { OrderStatus } from '@e-commerce-platform/types';
import { Injectable } from '@nestjs/common';

import { lockPaymentOrder } from '../payments/payment-order-lock';

const customerPaymentPageSize = 20;
const customerPaymentOrderBy: Prisma.PaymentOrderByWithRelationInput[] = [
  { attempt: { sort: 'desc', nulls: 'last' } },
  { createdAt: 'desc' },
  { id: 'desc' },
];
const customerPaymentSelect = {
  id: true,
  provider: true,
  attempt: true,
  method: true,
  status: true,
  amount: true,
  currency: true,
  createdAt: true,
  expiresAt: true,
  history: {
    select: { fromStatus: true, toStatus: true, createdAt: true },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: 10,
  },
  transactions: {
    where: {
      transactionType: 'CHARGE',
      status: 'SUCCEEDED',
      externalTransactionId: { not: null },
    },
    select: { externalTransactionId: true },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: 1,
  },
} satisfies Prisma.PaymentSelect;

function customerPaymentPage(
  payments: Prisma.PaymentGetPayload<{ select: typeof customerPaymentSelect }>[],
) {
  const page = payments.slice(0, customerPaymentPageSize);
  return {
    attempts: page.map((payment) => ({
      id: payment.id,
      attempt: payment.attempt,
      method: payment.method,
      status: payment.status,
      amount: payment.amount.toFixed(2),
      currency: payment.currency,
      createdAt: payment.createdAt,
      expiresAt: payment.expiresAt,
      transactionReference: payment.transactions[0]?.externalTransactionId ?? null,
      history: [...payment.history].reverse(),
    })),
    nextCursor:
      payments.length > customerPaymentPageSize
        ? page[customerPaymentPageSize - 1].id
        : null,
  };
}

@Injectable()
export class OrderRepository {
  constructor(private readonly databaseService: DatabaseService) {}

  async getMyOrderDetail(userId: string, orderId: string) {
    const order = await this.databaseService.order.findFirst({
      where: {
        userId,
        id: orderId,
      },
      select: {
        id: true,
        orderNumber: true,
        status: true,
        paymentStatus: true,
        subtotalAmount: true,
        discountAmount: true,
        shippingFee: true,
        taxAmount: true,
        totalAmount: true,
        recipientName: true,
        recipientPhone: true,
        shippingAddress: true,
        createdAt: true,
        updatedAt: true,
        payments: {
          where: { provider: { not: 'COD' } },
          orderBy: customerPaymentOrderBy,
          take: customerPaymentPageSize + 1,
          select: customerPaymentSelect,
        },
        items: {
          select: {
            id: true,
            productId: true,
            productNameSnapshot: true,
            skuSnapshot: true,
            unitPriceSnapshot: true,
            quantity: true,
            totalPrice: true,
          },
        },
      },
    });
    if (!order) return null;

    const { payments, ...detail } = order;
    return {
      ...detail,
      payments: payments.slice(0, 1).map(({ id, provider, status }) => ({
        id,
        provider,
        status,
      })),
      paymentHistory: customerPaymentPage(payments),
    };
  }

  async getMyOrderPaymentHistory(userId: string, orderId: string, before: string) {
    const scope: Prisma.PaymentWhereInput = {
      orderId,
      order: { userId },
      provider: { not: 'COD' },
    };
    const cursor = await this.databaseService.payment.findFirst({
      where: { ...scope, id: before },
      select: { id: true, attempt: true, createdAt: true },
    });
    if (!cursor) return null;

    // Old provider placeholders may have no attempt number and sort last.
    const older: Prisma.PaymentWhereInput =
      cursor.attempt === null
        ? {
            attempt: null,
            OR: [
              { createdAt: { lt: cursor.createdAt } },
              { createdAt: cursor.createdAt, id: { lt: cursor.id } },
            ],
          }
        : { OR: [{ attempt: { lt: cursor.attempt } }, { attempt: null }] };
    const payments = await this.databaseService.payment.findMany({
      where: { ...scope, ...older },
      orderBy: customerPaymentOrderBy,
      take: customerPaymentPageSize + 1,
      select: customerPaymentSelect,
    });
    return customerPaymentPage(payments);
  }

  async listOrders(
    where: Prisma.OrderWhereInput,
    orderBy: Prisma.OrderOrderByWithRelationInput,
    page: number,
    limit: number,
  ) {
    return this.databaseService.$transaction([
      this.databaseService.order.findMany({
        where,
        orderBy,
        skip: (page - 1) * limit,
        take: limit,
        select: {
          id: true,
          orderNumber: true,
          status: true,
          paymentStatus: true,
          subtotalAmount: true,
          discountAmount: true,
          shippingFee: true,
          taxAmount: true,
          totalAmount: true,
          createdAt: true,
          updatedAt: true,
        },
      }),
      this.databaseService.order.count({ where }),
    ]);
  }

  async listAdminOrders(
    where: Prisma.OrderWhereInput,
    orderBy: Prisma.OrderOrderByWithRelationInput,
    page: number,
    limit: number,
  ) {
    return this.databaseService.$transaction([
      this.databaseService.order.findMany({
        where,
        orderBy,
        skip: (page - 1) * limit,
        take: limit,
        select: {
          id: true,
          orderNumber: true,
          status: true,
          paymentStatus: true,
          totalAmount: true,
          createdAt: true,
          updatedAt: true,
          user: {
            select: {
              id: true,
              email: true,
              fullName: true,
              phone: true,
            },
          },
          _count: {
            select: {
              items: true,
            },
          },
        },
      }),
      this.databaseService.order.count({ where }),
    ]);
  }

  getAdminOrderDetail(id: string, client: DbClient = this.databaseService) {
    return client.order.findFirst({
      where: { id },
      select: {
        id: true,
        orderNumber: true,
        status: true,
        paymentStatus: true,
        subtotalAmount: true,
        discountAmount: true,
        shippingFee: true,
        taxAmount: true,
        totalAmount: true,
        recipientName: true,
        recipientPhone: true,
        shippingAddress: true,
        createdAt: true,
        updatedAt: true,
        user: {
          select: {
            id: true,
            email: true,
            fullName: true,
            phone: true,
          },
        },
        voucher: {
          select: {
            id: true,
            code: true,
            discountType: true,
            discountValue: true,
          },
        },
        voucherRedemption: {
          select: {
            id: true,
            discountAmount: true,
            redeemedAt: true,
            releasedAt: true,
          },
        },
        payments: {
          orderBy: {
            createdAt: 'desc',
          },
          select: {
            id: true,
            attempt: true,
            externalPaymentId: true,
            expiresAt: true,
            history: {
              select: {
                id: true,
                fromStatus: true,
                toStatus: true,
                reason: true,
                createdAt: true,
              },
              orderBy: { createdAt: 'asc' },
            },
            transactions: {
              select: {
                externalTransactionId: true,
                status: true,
                createdAt: true,
              },
              orderBy: { createdAt: 'desc' },
            },
            webhookEvents: {
              select: {
                id: true,
                eventType: true,
                processingStatus: true,
                receivedAt: true,
              },
              orderBy: { receivedAt: 'desc' },
              take: 20,
            },
            provider: true,
            method: true,
            status: true,
            amount: true,
            currency: true,
            createdAt: true,
            updatedAt: true,
          },
        },
        items: {
          select: {
            id: true,
            productId: true,
            productNameSnapshot: true,
            skuSnapshot: true,
            unitPriceSnapshot: true,
            quantity: true,
            totalPrice: true,
          },
        },
        statusHistories: {
          orderBy: {
            createdAt: 'desc',
          },
          select: {
            id: true,
            fromStatus: true,
            toStatus: true,
            note: true,
            createdAt: true,
            changedByUser: {
              select: {
                id: true,
                email: true,
                fullName: true,
              },
            },
          },
        },
      },
    });
  }

  lockOrder(id: string, transaction: TransactionClient) {
    return lockPaymentOrder(transaction, id);
  }

  findOrderByIdWithItems(id: string, client: DbClient = this.databaseService) {
    return client.order.findFirst({
      where: { id },
      include: {
        items: true,
        payments: {
          where: { provider: { not: 'COD' } },
          select: { id: true },
          take: 1,
        },
      },
    });
  }

  updateOrderStatus(
    id: string,
    status: OrderStatus,
    client: DbClient = this.databaseService,
  ) {
    return client.order.update({
      where: { id },
      data: { status },
    });
  }

  async updateOrderStatusWhenCurrentStatusIn(
    id: string,
    currentStatuses: OrderStatus[],
    nextStatus: OrderStatus,
    client: DbClient = this.databaseService,
  ) {
    const result = await client.order.updateMany({
      where: {
        id,
        status: {
          in: currentStatuses,
        },
      },
      data: {
        status: nextStatus,
      },
    });

    if (result.count === 0) {
      return null;
    }

    return this.getOrderById(id, client);
  }

  getOrderById(id: string, client: DbClient = this.databaseService) {
    return client.order.findFirst({
      where: { id },
    });
  }
}
