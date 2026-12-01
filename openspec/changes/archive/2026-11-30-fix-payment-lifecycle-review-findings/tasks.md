## 1. Reconciliation

- [x] 1.1 Advance through bounded batches while preserving retryability and shutdown behavior.
- [x] 1.2 Verify progress past 50 failing orders and concurrent expiring workers with PostgreSQL.

## 2. Customer payment views

- [x] 2.1 Display order and attempt status separately and refresh backend action permissions.
- [x] 2.2 Expose paginated customer-safe payment attempts in order details while preserving the latest attempt summary and COD.
- [x] 2.3 Verify stale results, refresh, cross-tab changes, history, ownership and response fields with component, contract and browser tests.

## 3. Verification

- [x] 3.1 Update payment and API documentation.
- [x] 3.2 Verify lint, typecheck, builds, Jest, HTTP contracts, PostgreSQL, and the production Compose browser matrix.
- [x] 3.3 Validate and archive the change.

## Verification evidence

| Suite | Reviewed commit | Follow-up fixes |
| --- | ---: | ---: |
| API Jest | 177 | 186 |
| Web Jest | 57 | 62 |
| HTTP contracts | 113 | 117 |
| PostgreSQL integration | 40 | 43 |
| Playwright browser executions | 171 | 177 |

Four payment-result component cases and three PostgreSQL regression cases reproduced the findings on the reviewed commit. The follow-up passed lint, TypeScript checks, Jest coverage gates, API contracts, PostgreSQL integration, production builds, and Compose smoke across Chromium, Firefox, and WebKit. Strict OpenSpec validation passed for this change and its affected specifications.

- [Reviewed commit's CI](https://github.com/hungnguyendz9913/e-commerce-platform/actions/runs/46291037846)
- [Follow-up implementation CI](https://github.com/hungnguyendz9913/e-commerce-platform/actions/runs/46349646487)
