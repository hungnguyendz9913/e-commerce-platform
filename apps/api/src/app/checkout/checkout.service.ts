import {
  ConflictException,
  UnprocessableEntityException,
  Injectable,
} from '@nestjs/common';
import { TransactionService } from '@e-commerce-platform/database';
import {
  ApplyVoucherDto,
  CheckoutDto,
  CheckoutPaymentProvider,
} from '@e-commerce-platform/api-contracts';
import { CheckoutRepository } from './checkout.repository';
import { InventoryService } from '../inventory/inventory.service';
import { CheckoutCartValidator } from './checkout-cart.validator';
import { CheckoutTotalsService } from './checkout-totals.service';
import { CheckoutOrderFactory } from './checkout-order.factory';
import { PaymentAttemptService } from '../payments/payment-attempt.service';
import { MockPaymentProvider } from '../payments/mock-payment.provider';
import { VoucherService } from '../vouchers/voucher.service';

@Injectable()
export class CheckoutService {
  constructor(
    private readonly checkoutRepository: CheckoutRepository,
    private readonly transactionService: TransactionService,
    private readonly inventoryService: InventoryService,
    private readonly checkoutCartValidator: CheckoutCartValidator,
    private readonly checkoutTotalsService: CheckoutTotalsService,
    private readonly checkoutOrderFactory: CheckoutOrderFactory,
    private readonly paymentAttempts: PaymentAttemptService,
    private readonly voucherService: VoucherService,
    private readonly mockPaymentProvider: MockPaymentProvider,
  ) {}

  async validateCheckout(userId: string, dto: CheckoutDto) {
    this.isOnlineCheckout(dto);
    const cart = await this.checkoutRepository.findActiveCartWithItems(userId);
    this.checkoutCartValidator.assertCartNotEmpty(cart);
    this.checkoutCartValidator.assertCartItemsValid(cart.items);
    return this.checkoutTotalsService.buildCheckoutSummary(
      userId,
      cart.items,
      dto.voucherCode,
    );
  }

  async applyVoucher(userId: string, dto: ApplyVoucherDto) {
    const cart = await this.checkoutRepository.findActiveCartWithItems(userId);
    this.checkoutCartValidator.assertCartNotEmpty(cart);
    this.checkoutCartValidator.assertCartItemsValid(cart.items);
    const summary = await this.checkoutTotalsService.buildCheckoutSummary(
      userId,
      cart.items,
      dto.voucherCode,
    );

    return {
      voucherCode: summary.voucher?.voucherCode ?? dto.voucherCode,
      subtotal: summary.subtotal,
      discount: summary.discount,
      shippingFee: summary.shippingFee,
      total: summary.total,
    };
  }

  async createOrderFromCart(userId: string, dto: CheckoutDto) {
    const online = this.isOnlineCheckout(dto);
    return this.transactionService.runSerializable(async (tx) => {
      const cart = await this.checkoutRepository.findActiveCartWithItems(
        userId,
        tx,
      );
      this.checkoutCartValidator.assertCartNotEmpty(cart);
      this.checkoutCartValidator.assertCartItemsValid(cart.items);

      const claimResult = await this.checkoutRepository.claimCartForCheckout(
        cart.id,
        tx,
      );

      if (claimResult.count !== 1) {
        throw new ConflictException({
          code: 'CART_CHECKOUT_CONFLICT',
          message: 'Cart is already being checked out.',
        });
      }

      const summary = await this.checkoutTotalsService.buildCheckoutSummary(
        userId,
        cart.items,
        dto.voucherCode,
        tx,
      );

      const orderNumber = this.generateOrderNumber();

      const deadline = online ? this.mockPaymentProvider.deadline() : undefined;
      const order = await this.checkoutRepository.createOrder(
        {
          ...this.checkoutOrderFactory.buildOrderData({
            userId,
            dto,
            summary,
            orderNumber,
          }),
          ...(deadline && { paymentDeadline: deadline }),
        },
        tx,
      );

      const orderItems = this.checkoutOrderFactory.buildOrderItems(
        cart.items,
        order.id,
      );

      await this.checkoutRepository.createOrderItems(orderItems, tx);

      for (const item of cart.items) {
        await this.inventoryService.deductStockForCheckout(
          item.productId,
          item.quantity,
          order.id,
          tx,
        );
      }

      if (summary.voucher) {
        const canApplyVoucher =
          await this.voucherService.isVoucherAvailableForUser(
            summary.voucher.voucherId,
            userId,
            tx,
          );

        if (!canApplyVoucher) {
          throw new UnprocessableEntityException({
            code: 'BUSINESS_RULE_VIOLATION',
            message: 'Voucher usage limit for this user has been reached.',
          });
        }

        await this.voucherService.createVoucherRedemption({
          userId,
          orderId: order.id,
          voucherId: summary.voucher.voucherId,
          discountAmount: summary.discount,
          client: tx,
        });
      }

      if (!deadline) return { order };

      const payment = await this.paymentAttempts.create(order, deadline, 1, tx);
      return { order, ...payment };
    });
  }

  private isOnlineCheckout(dto: CheckoutDto) {
    const online = dto.paymentProvider !== CheckoutPaymentProvider.COD;
    if (online && !this.mockPaymentProvider.enabled) {
      throw new UnprocessableEntityException(
        'Simulated online payment is disabled',
      );
    }
    return online;
  }

  private generateOrderNumber(): string {
    const timestamp = Date.now();
    const random = Math.floor(Math.random() * 10000)
      .toString()
      .padStart(4, '0');
    return `ORD-${timestamp}-${random}`;
  }
}
