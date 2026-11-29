import type { TransactionClient } from '@e-commerce-platform/database';

// Every operation that changes online commerce state takes this lock first.
export async function lockPaymentOrder(tx: TransactionClient, orderId: string) {
  await tx.$queryRaw`SELECT id FROM orders WHERE id = ${orderId}::uuid FOR UPDATE`;
}
