import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { DatabaseService } from '@e-commerce-platform/database';
import { PaymentService } from './payment.service';

@Injectable()
export class PaymentReconciler implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PaymentReconciler.name);
  private timer?: NodeJS.Timeout;
  private stopped = false;

  constructor(
    private readonly database: DatabaseService,
    private readonly payments: PaymentService,
  ) {}

  onModuleInit() {
    this.schedule();
  }

  onModuleDestroy() {
    this.stopped = true;
    clearTimeout(this.timer);
  }

  private schedule() {
    if (this.stopped) return;
    this.timer = setTimeout(() => {
      void this.reconcile()
        .catch((error: unknown) =>
          this.logger.error('Payment reconciliation failed', error),
        )
        .finally(() => this.schedule());
    }, 5_000);
    this.timer.unref();
  }

  private async reconcile() {
    const orders = await this.database.order.findMany({
      where: {
        status: 'PENDING',
        paymentStatus: { not: 'SUCCEEDED' },
        paymentDeadline: { not: null },
        OR: [
          { paymentDeadline: { lte: new Date() } },
          {
            payments: {
              some: {
                provider: 'MOCK',
                status: { in: ['PENDING', 'PROCESSING'] },
                mockSession: { outcome: { not: null } },
              },
            },
          },
        ],
      },
      select: { id: true },
      orderBy: [{ paymentDeadline: 'asc' }, { id: 'asc' }],
      take: 50,
    });
    for (const { id } of orders) {
      if (this.stopped) return;
      try {
        await this.payments.reconcileOrder(id);
      } catch (error) {
        this.logger.error(
          `Payment reconciliation failed for order ${id}`,
          error,
        );
      }
    }
  }
}
