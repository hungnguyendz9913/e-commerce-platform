## 1. Payment lifecycle

- [x] 1.1 Add the attempt schema, database constraints, audit records, and provider adapter.
- [x] 1.2 Wire checkout, webhook verification, retries, order cancellation, and reconciliation.
- [x] 1.3 Verify state transitions and signature validation with unit tests.

## 2. Customer, admin, and deployment

- [x] 2.1 Add demo gateway, backend-driven result and order status, and admin attempt history.
- [x] 2.2 Configure demo mode for Compose and its isolated smoke stack.
- [x] 2.3 Update architecture, API, schema, testing, and deployment documentation.

## 3. Verification

- [x] 3.1 Verify PostgreSQL concurrency, idempotency, and rollback.
- [x] 3.2 Verify Playwright on Chromium, Firefox, and WebKit and run production Docker smoke.
- [x] 3.3 Run lint, typecheck, builds, unit and contract suites, and validate and archive the change.

## Verification evidence

| Suite | Baseline on main | Payment lifecycle |
| --- | ---: | ---: |
| API Jest | 152 | 177 |
| Web Jest | 55 | 57 |
| HTTP contracts | 113 | 113 |
| PostgreSQL 17 integration | 30 | 40 |
| Playwright browser executions | 159 | 171 |

Lint, type checking, production API and Next.js builds, and strict OpenSpec validation passed. PostgreSQL 17 applied both migrations and verified retry contention, late and duplicate events, success versus expiration and cancellation, rollback, and reservation release. The production Compose stack verified SMTP and authentication, and passed Playwright on Chromium, Firefox, and WebKit. [Production Docker browser job](https://github.com/hungnguyendz9913/e-commerce-platform/actions/runs/46290267893/job/141432060237)
