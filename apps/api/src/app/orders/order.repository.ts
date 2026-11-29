import {
  DatabaseService,
  TransactionClient,
  DbClient,
  Prisma,
} from '@e-commerce-platform/database';
import { OrderStatus } from '@e-commerce-platform/types';
import { Injectable } from '@nestjs/common';

import { lockPaymentOrder } from '../payments/payment-order-lock';

@Injectable()
export class OrderRepository {
  constructor(private readonly databaseService: DatabaseService) {}

  getMyOrderDetail(userId: string, orderId: string) {
    return this.databaseService.order.findFirst({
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
          orderBy: [
            { attempt: { sort: 'desc', nulls: 'last' } },
            { createdAt: 'desc' },
          ],
          take: 1,
          select: { id: true, provider: true, status: true },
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
