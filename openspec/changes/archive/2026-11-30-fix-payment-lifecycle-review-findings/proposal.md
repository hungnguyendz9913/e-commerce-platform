## Why

The reconciliation worker can repeatedly select the same failing orders, a result URL can misstate a paid order, and customer order details omit earlier payment attempts.

## What Changes

- Advance reconciliation through bounded batches and revisit failures on the next pass.
- Show order payment status and the selected attempt separately. Refresh backend action permissions as the order changes.
- Include a paginated, customer-safe payment attempt history in customer order details.

## Capabilities

### Modified Capabilities

- `payments`: fair reconciliation and authoritative order payment status on result pages.
- `orders`: read-only customer payment attempt history.
- `customer-commerce`: payment result presentation and refresh.
- `customer-account`: payment attempt history in order details.

## Impact

NestJS payment and order reads, Next.js customer views, and the existing verification suites. The changes use the existing PostgreSQL schema and payment transaction paths.
