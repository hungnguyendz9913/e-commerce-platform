import type { Payment } from '@e-commerce-platform/database';

export function isActivePayment(status: Payment['status']) {
  return status === 'PENDING' || status === 'PROCESSING';
}

export function isRetryablePayment(status: Payment['status']) {
  return status === 'FAILED' || status === 'CANCELED';
}
