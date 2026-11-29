## Why

ShopVN checkout reserves stock and vouchers, but online payments currently stop at placeholder redirects. A local demonstration gateway makes the lifecycle testable, including concurrent delivery, expiration, and recovery.

## What Changes

- Add a provider adapter, persistent simulated sessions, signed events, and payment attempt history.
- Connect checkout, order cancellation, and reconciliation to transactional payment state changes.
- Add customer and administrator views, deployment configuration, and coverage through the existing test suites.

## Capabilities

### Modified Capabilities

- `payments`: verified mock payment attempts and reconciliation.
- `checkout`: gated simulated online checkout with a local redirect.
- `orders`: serialize payment and order changes and release reservations exactly once.

## Impact

NestJS payment, checkout, order and voucher modules, Prisma and PostgreSQL, Next.js storefront and admin, production Compose and CI. MoMo and VNPay credentials and financial transactions are outside scope.
