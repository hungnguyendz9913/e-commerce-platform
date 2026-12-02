# Resilience verification

## Executed and reproducible cases

The PostgreSQL suite uses a disposable identity-checked database and asserts committed state outside failed transactions. `security-resilience.spec.ts` opens a dedicated database connection, writes an uncommitted stock change, terminates only that connection by its observed backend PID, verifies COMMIT fails, checks stock remains five and confirms the real API can read the product afterward. It never terminates an arbitrary pooled connection.

Existing transaction tests preserve stock, order, voucher and cart consistency after statement/commit faults. Existing payment tests cover lost callbacks, deduplication, retries, interrupted outcome delivery, reconciler starvation, multi-worker release, deadline/success races and charge-write rollback. These scenarios were audited and reused rather than duplicated. The SMTP unit suite checks delivery failures and production Compose sends real test messages to Mailpit.

Frontend regressions cover API timeout, transient unavailability, malformed success JSON, session expiration, failed cart changes, checkout validation/creation recovery and pending payment mutations. Fake clocks control polling; no test waits for an arbitrary sleep. Unit mocks at these boundaries do not prove a network outage end-to-end.

## Disposable container faults

`node deploy/quality/resilience.mjs` requires a `shopvn-quality-*` Compose project, a verified loopback `shopvn_test[_suffix]` database owned by `shopvn_test` and the generated performance fixture. It creates a real COD order, stops and restores the API, stops and restores PostgreSQL, observes the outage, checks the customer's committed order is unchanged and rejects sensitive diagnostics in failure responses. Recovery runs in `finally`; the workflow removes all disposable volumes in its final cleanup step. Its report is `test-output/resilience/recovery.json`.

The dedicated GitHub extended job has executed this container recovery step successfully. Final revision/CI references are recorded in the engineering report. This does not prove arbitrary host crash durability, SMTP provider recovery, backup restoration or recovery during every possible in-flight instruction.

[Executed recovery evidence](evidence/recovery.json) records both API and PostgreSQL outages observed and the committed order preserved at remote `9fb5176` in extended workflow `46797518056`.
