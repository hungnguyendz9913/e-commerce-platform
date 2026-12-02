# Fresh audit — 2026-12-01

Source: `c6ec74b` (main after PR #5). Node 24.22.3, Linux x64. Full-source totals and business-domain measurements: [baseline.json](baseline.json). `NX_ISOLATE_PLUGINS=false NX_DAEMON=false NX_NO_CLOUD=true npm run test:coverage` passes 186 API tests / 34 suites and 62 web tests / 8 suites, zero failed or skipped. Jest reports 8.356 s API and 4.255 s web including coverage/reporting. These supersede historical measurements in testing.md.

| Target | Statements | Branches | Functions | Lines |
| ------ | ---------: | -------: | --------: | ----: |
| API    |      74.80 |    55.35 |     62.62 | 74.98 |
| Web    |      38.88 |    39.19 |     35.65 | 39.87 |

## Requirements-to-test traceability and risk

| Requirement/domain               | Existing executable evidence                                                                  | Gap and priority                                                                                  |
| -------------------------------- | --------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| SRS 3.1–3.2 authentication/users | auth.service.spec.ts, auth-profile.spec.ts, auth-integrity.spec.ts, customer-account browser  | High: abuse controls/security tooling; shared guard source is outside API coverage                |
| SRS 3.3 catalog/categories       | products.service.spec.ts, catalog.spec.tsx, products.public.spec.ts, catalog.spec.ts          | Medium: component failure states and runtime response drift                                       |
| SRS 3.4 cart                     | cart.service.spec.ts, carts/cart.spec.ts, commerce.spec.ts, customer browser                  | High: pending mutations and failures in CartPageClient                                            |
| SRS 3.5 checkout                 | checkout.service.spec.ts, contention.spec.ts, integrity-transactions.ts                       | High: pending validation permits repeated UI submit; arithmetic properties/mutations              |
| SRS 3.5 vouchers                 | voucher.service.spec.ts, vouchers/\*.spec.ts, contention.spec.ts                              | High: eligibility/discount boundary properties; low repository coverage                           |
| SRS 3.6 orders/admin             | order.service.spec.ts, orders/\*.spec.ts, order-payment.spec.ts, admin browser                | High: transition mutation assertions and ownership negative cases                                 |
| SRS 3.7 inventory                | inventory.service.spec.ts, contention.spec.ts                                                 | High: numeric input boundaries; property checks of committed operation intent                     |
| SRS 3.8 simulated payment        | payment.service.spec.ts, mock-payment.provider.spec.ts, mock-payment.spec.ts, payment browser | High: dedicated payment coverage floors, malformed/signed callback contract, mutation sensitivity |
| Quality/accessibility            | stable role selectors and responsive browser tests                                            | High: axe scans, mobile browser projects, keyboard/focus manual assessment                        |
| Performance/resilience           | catalog k6; PostgreSQL write/commit faults; reconciler unit tests                             | High: authenticated writes, saturation profiles, resource diagnostics, restart recovery           |

## Layer assessment (static inspection)

Jest repositories/services use mocks; controller HTTP tests stub services and authentication. They cannot prove SQL constraints, committed rollback or production authorization. PostgreSQL fixtures use the real AppModule, JWT/roles and migrations, database identity checks, fixed-table cleanup and an advisory suite lock. Existing contention synchronization should be reused. Browser fixtures isolate customers/products, run three engines with no automatic retry, and keep screenshots/traces. Avoid duplicating already-proven payment races and cancellation stock restoration.

Existing full-source coverage includes untested modules; backend repositories and frontend route/render branches constrain attainable global floors. Keep all exclusions and existing floors; add tests with business or user-visible assertions and ratchet measured gates. The numeric proposal targets remain goals until achieved. No OpenAPI JSON/YAML runtime schema is present (API contract is Markdown/DTOs); tests can validate response structure explicitly but cannot claim whole-contract OpenAPI drift detection.

## Baseline execution boundaries

Unit/component and stubbed HTTP suites run locally. Initially no Docker, PostgreSQL, k6 or browser engines are installed. Native PostgreSQL can potentially be provisioned in scratch without changing repository dependencies. Production Compose requires Docker and remains a distinct verification boundary. CI durations and benchmark throughput must come from actual runs, never from this static audit. Detailed execution outcomes are recorded in the final report.

The expanded verification completed on 2026-12-02. Baseline HTTP execution passed 117 cases and native PostgreSQL passed 43. A new main-only production browser/CI baseline was unavailable locally because Docker/system WebKit dependencies were absent; the 177-case base matrix was inventoried and an intermediate feature CI ran that original matrix. Current production CI subsequently ran every original case plus the additions (264 passed). Native before/after retry benchmarks are identified by their campaign scope and are not misrepresented as an executed main-only storefront benchmark. See the engineering report for these execution distinctions.
