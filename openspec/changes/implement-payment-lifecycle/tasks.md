## 1. Payment lifecycle

- [ ] 1.1 Add the attempt schema, database constraints, audit records, and provider adapter.
- [ ] 1.2 Wire checkout, webhook verification, retries, order cancellation, and reconciliation.
- [ ] 1.3 Verify state transitions and signature validation with unit tests.

## 2. Customer, admin, and deployment

- [ ] 2.1 Add demo gateway, backend-driven result and order status, and admin attempt history.
- [ ] 2.2 Configure demo mode for Compose and its isolated smoke stack.
- [ ] 2.3 Update architecture, API, schema, testing, and deployment documentation.

## 3. Verification

- [ ] 3.1 Verify PostgreSQL concurrency, idempotency, and rollback.
- [ ] 3.2 Verify Playwright on Chromium, Firefox, and WebKit and run production Docker smoke.
- [ ] 3.3 Run lint, typecheck, builds, unit and contract suites, and validate and archive the change.
