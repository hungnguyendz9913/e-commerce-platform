## 1. Reconciliation

- [ ] 1.1 Advance through bounded batches while preserving retryability and shutdown behavior.
- [ ] 1.2 Verify progress past 50 failing orders and concurrent expiring workers with PostgreSQL.

## 2. Customer payment views

- [ ] 2.1 Display order and attempt status separately and refresh backend action permissions.
- [ ] 2.2 Expose paginated customer-safe payment attempts in order details while preserving the latest attempt summary and COD.
- [ ] 2.3 Verify stale results, refresh, cross-tab changes, history, ownership and response fields with component, contract and browser tests.

## 3. Verification

- [ ] 3.1 Update payment and API documentation.
- [ ] 3.2 Verify lint, typecheck, builds, Jest, HTTP contracts, PostgreSQL, and the production Compose browser matrix.
- [ ] 3.3 Validate and archive the change.
