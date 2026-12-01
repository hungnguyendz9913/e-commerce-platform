import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { InventoryModule } from '../inventory/inventory.module';
import { MockPaymentProvider } from './mock-payment.provider';
import { PaymentAttemptService } from './payment-attempt.service';
import { PaymentController } from './payment.controller';
import { PaymentReconciler } from './payment-reconciler';
import { PaymentReservationService } from './payment-reservation.service';
import { PaymentService } from './payment.service';

@Module({
  imports: [AuthModule, InventoryModule],
  controllers: [PaymentController],
  providers: [
    MockPaymentProvider,
    PaymentAttemptService,
    PaymentReservationService,
    PaymentService,
    PaymentReconciler,
  ],
  exports: [
    MockPaymentProvider,
    PaymentAttemptService,
    PaymentReservationService,
  ],
})
export class PaymentModule {}
