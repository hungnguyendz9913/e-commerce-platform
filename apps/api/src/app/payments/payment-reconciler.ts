import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { DatabaseService } from '@e-commerce-platform/database';
import { PaymentService } from './payment.service';

const batchSize = 50;

@Injectable()
export class PaymentReconciler implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PaymentReconciler.name);
  private timer?: NodeJS.Timeout;
  private inFlight?: Promise<void>;
  private stopped = false;
  private scan?: { cutoff: Date; deadline: Date; id: string };

  constructor(
    private readonly database: DatabaseService,
    private readonly payments: PaymentService,
  ) {}

  onModuleInit() {
    this.schedule();
  }

  async onModuleDestroy() {
    this.stopped = true;
    clearTimeout(this.timer);
    await this.inFlight;
  }

  private schedule() {
    if (this.stopped) return;
    this.timer = setTimeout(() => {
      this.inFlight = this.reconcileBatch()
        .catch((error: unknown) =>
          this.logger.error('Payment reconciliation failed', error),
        )
        .finally(() => this.schedule());
    }, 5_000);
    this.timer.unref();
  }

  async reconcileBatch() {
    if (this.stopped) return;
    const now = new Date();
    const scan = this.scan;
    const cutoff = scan?.cutoff ?? now;
    const orders = await this.database.order.findMany({
      where: {
        status: 'PENDING',
        paymentStatus: { not: 'SUCCEEDED' },
        paymentDeadline: { not: null },
        createdAt: { lte: cutoff },
        OR: [
          { paymentDeadline: { lte: now } },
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
        ...(scan && {
          AND: {
            OR: [
              { paymentDeadline: { gt: scan.deadline } },
              { paymentDeadline: scan.deadline, id: { gt: scan.id } },
            ],
          },
        }),
      },
      select: { id: true, paymentDeadline: true },
      orderBy: [{ paymentDeadline: 'asc' }, { id: 'asc' }],
      take: batchSize,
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
    const last = orders.at(-1);
    // Resume after every visited order, including failures. Retry failures
    // from the start after reaching the end of this finite pass.
    this.scan =
      orders.length === batchSize && last?.paymentDeadline
        ? { cutoff, deadline: last.paymentDeadline, id: last.id }
        : undefined;
  }
}
