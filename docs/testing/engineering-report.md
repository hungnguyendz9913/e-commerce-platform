# ShopVN quality engineering report

Review branch: `feat/comprehensive-quality-engineering`. Base: main `c6ec74b3bb7f14db5b2e2c89f91353ce4a8aeb8b`, after payment PR #5. [Pull request #6](https://github.com/hungnguyendz9913/e-commerce-platform/pull/6) targets main and is not merged. Local source revision `0fdf69b` corresponds to remote `7372cc634f6a748a1b7fcf14b76a69b335685102` with an identical Git tree. Subsequent verification-harness hardening uses the same application source; final run references are recorded below.

## 1. Initial assessment

The Nx application already had meaningful Jest service/component tests, stubbed controller HTTP contracts, identity-protected real PostgreSQL races and rollback tests, production Docker/SMTP verification and three desktop browser engines. The simulated payment lifecycle already had security, idempotency, transaction and reconciliation guarantees. Reused those layers and their assertions. The fresh audit found weak category/user service tests, missing payment coverage floors, checkout pending-validation behavior, limited component recovery assertions and no integrated property/mutation/axe/mobile/full-commerce campaigns. [Audit and risk priorities](testing-audit.md), [endpoint traceability](requirements-traceability.md).

## 2. Implemented improvements

Added deterministic production-code properties, selected mutation sensitivity, category hierarchy/profile boundary assertions, signed payment HTTP contracts, disabled-account/refresh races, connection-loss rollback, checkout and payment recovery components, real mobile purchase checks, independent axe page cases, security-header/reflected-search assertions, bounded commerce benchmarks, post-write invariants, resource diagnostics, API/database restart recovery and explicit dependency/passive-scan regression policies. Measured source floors increased without excluding uncovered files or reducing existing gates.

## 3. Testing architecture

| Layer                    | Actual boundary                                         | What it establishes                                                                      |
| ------------------------ | ------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| Jest / Testing Library   | Isolated business logic and rendered components         | Decisions, observable pending/error/recovery behavior, full-source coverage              |
| fast-check / Stryker     | Production decisions with generated inputs or mutations | Reproducible arithmetic/security invariants and selected assertion sensitivity           |
| Playwright HTTP          | Real Nest controllers/DTOs with stubbed services/auth   | Status/shape/input/role contracts; no SQL guarantee                                      |
| PostgreSQL integration   | Real AppModule, JWT/roles, Prisma and migrations        | Committed constraints, ownership, races and rollback                                     |
| Production browser       | Next + Nest + PostgreSQL + HTTPS cookies                | Customer/admin/payment UI journeys, responsive behavior and accessibility                |
| k6 / recovery / security | Disposable loopback stack                               | Measured load limits, committed invariants, controlled restarts and scoped scan findings |

The database identity, dedicated ownership, advisory suite lock, serializable isolation, retry budget, signed callbacks and cleanup protections remain intact. No merchant credentials or real financial transactions are used. Commands and environment boundaries: [strategy](testing-strategy.md), [testing guide](../testing.md).

## 4. Before-and-after counts

| Layer                    | Fresh starting evidence                                                                  | Upgraded executed evidence                                                                                    |
| ------------------------ | ---------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| API Jest                 | 186 passed, 34 suites, 0 failed/skipped                                                  | 271 passed, 38 suites, 0 failed/skipped                                                                       |
| Web Jest                 | 62 passed, 8 suites, 0 failed/skipped                                                    | 76 passed, 10 suites, 0 failed/skipped                                                                        |
| Stubbed HTTP             | 117 passed                                                                               | 131 passed                                                                                                    |
| PostgreSQL               | 43 passed                                                                                | 47 passed; separately 25 contention/payment/security cases repeated five times: 125 passed                    |
| Browser                  | 177 configured desktop executions at base; not a newly executed main-only local baseline | 264 passed in 271.48 seconds, 0 failed/skipped/flaky, across five projects; [evidence](evidence/browser.json) |
| Node passive-review gate | Absent                                                                                   | 4 passed                                                                                                      |

Original 177 browser executions passed in intermediate feature CI `46668850467`; that is distinct from a fresh run at the main baseline. Local expanded Chromium/Firefox/mobile Chromium execution passed 165 cases before the later security additions. Do not add property-generated samples or repeated races to the unique Jest counts. Local JSON-derived API worker test duration changed 7.804 → 8.723 seconds and web 3.069 → 4.011 seconds; these are single shared-host observations rather than test-speed claims. CI adds independent build/install/browser costs.

## 5. Coverage

| Target | Statements before → after | Branches      | Functions     | Lines         |
| ------ | ------------------------- | ------------- | ------------- | ------------- |
| API    | 74.80 → 80.27             | 55.35 → 61.41 | 62.62 → 67.24 | 74.98 → 80.25 |
| Web    | 38.88 → 46.33             | 39.19 → 47.35 | 35.65 → 42.45 | 39.87 → 47.42 |

Payment directory lines are 91.70%; its service and provider have dedicated stricter floors. The broad aspirational backend/frontend targets are not achieved. [Domain comparison, exact floors and justified limits](coverage-report.md), [current evidence](evidence/coverage.json), [baseline](baseline.json). Browser and database execution are never merged into Jest percentages.

## 6. Mutation results

Executed 485 valid mutants across eight selected production files/ranges: 414 killed, 67 survived, four uncovered, no timeout/compile/runtime errors. Score **85.36%**, including uncovered mutants in the denominator; minimum remains 80%. Independent HMAC and exact state/limit assertions were strengthened after genuine survivors. Remaining regex/error/eligibility gaps stay visible. [Campaign and survivor review](mutation-report.md), [retained mutants](evidence/mutation.json). This is not a repository-wide score.

## 7. Performance benchmarks

Eight smoke workloads completed with zero unexpected failures and passed post-write invariants. Longer mixed load/stress/spike campaigns **failed their strict zero-error thresholds** while committed stock, order arithmetic and duplicate-charge invariants passed. Ten-user load observed unexpected HTTP failures fall from 1666/40731 (4.0903%) with immediate retry to 143/47636 (0.3002%) with bounded 100 ms base jitter. HTTP p95 improved in that observation; p99 increased. Do not infer guaranteed production capacity from shared-host measurements. The completed five-user soak recorded 616673 requests, 560 unexpected failures (0.0908%) and 81934 committed orders in 1830.19 seconds; it also failed the unchanged zero-error gate while all committed-state checks passed. [Profiles, all measured outcomes and reproduction](performance-report.md), [raw metric summaries](evidence/performance.json).

## 8. Security findings

Fresh npm audit reports 29 affected dependency entries: three critical, 19 high and seven moderate. A separate audit of unchanged main produced the same high/critical advisory identities. Full graph audit including development dependencies measured 98 affected entries on main and 101 on this branch: no new high/critical identity, but three new moderate tooling entries (Stryker core/runner and typed-rest-client) remain open. These are unresolved dependency graph risks, not 29 independently demonstrated exploits. The gate blocks new high/critical advisory pairs/escalation. Gitleaks reported no leaks in the scanned history; CodeQL security-extended executed successfully, which is not proof that every potential alert was manually triaged.

The passive scan exposed missing response headers and framework disclosure, now addressed and browser-tested. Global CSP remains confirmed debt. The exact unauthenticated `/forgot-password` anti-CSRF warning has a documented endpoint-specific review; actual reset requires a one-use emailed token. Abuse limiting remains missing. All findings stay in reports, including reviewed and informational results; a policy pass is not a clean scan. [Security report and review policy](security-report.md).

## 9. Accessibility findings

Addressed unnamed placeholder-image product links, measured insufficient text/badge contrast, small password controls, invalid definition-list totals, mobile checkout/cart track overflow and narrow catalog controls/pagination. Set document language to Vietnamese. Axe uses A/AA tags through WCAG 2.2 with no disabled rules and attaches page results; keyboard checks exercise focus. This does not establish full WCAG conformance or replace manual assistive-technology work. [Findings and limits](accessibility-report.md).

## 10. Resilience results

Real database connection termination rolled back an uncommitted stock write and the API recovered. Existing commit/statement faults, lost callbacks, reconciliation starvation, duplicate delivery and deadline races remain covered. Production Compose executed API stop/restart and PostgreSQL stop/restart while preserving a committed customer order; real SMTP smoke uses Mailpit. Browser/component timeout/session/malformed-response checks cover their named boundaries. These do not prove arbitrary host-crash durability, backup restoration or every possible in-flight interruption. [Evidence boundaries](resilience-report.md).

## 11. CI and specification verification

Verified implementation revision `9fb5176` runs:

- [Production Docker #46797517915](https://github.com/hungnguyendz9913/e-commerce-platform/actions/runs/46797517915): lint, typecheck, 271 API/76 web tests with coverage gates, 131 contracts, 47 PostgreSQL cases, production/SMTP smoke, all 264 browser tests and the existing catalog k6 gate passed.
- [Security analysis #46797517959](https://github.com/hungnguyendz9913/e-commerce-platform/actions/runs/46797517959): production dependency regression, secrets and CodeQL passed.
- [Extended quality #46797518056](https://github.com/hungnguyendz9913/e-commerce-platform/actions/runs/46797518056): 85.36% mutation, all eight commerce smokes, API/database restart recovery and ZAP 2.17.1 explicit review gate passed with shell pipefail enabled. The raw scan still contains reviewed debt and low/informational findings.

CI first-to-last-log spans were 131.88 seconds quality, 114.67 PostgreSQL, 251.45 mutation, 434.60 extended performance/recovery/security, 516.31 production/browser, 69.51 CodeQL and 71.61 dependency/secrets. Jobs run concurrently; these durations must not be summed as total pipeline wall time. A new main-only CI duration baseline was not executed. [Verification metadata](evidence/verification.json) retains the source/command boundaries and timestamps. Final report/archive commits receive another head verification; see the PR checks for that exact final head.

The subsequent malformed-severity guard was verified with four passing local Node cases (including a red/green regression), the actual retained ZAP JSON and a synthetic unknown-medium finding that exits through tee with status 1. Actionlint and changed-file formatting checks pass. Application source is unchanged from the successful implementation run.

Earlier CI failures were investigated: npm 11 lock output was incomplete for CI npm 10, an Ubuntu apt mirror stalled browser setup, ZAP's overridden image UID could not write its plan, the initial passive scan returned warnings, and the expanded Safari matrix exposed responsive pagination plus a streamed-page test race. Fixes preserve assertions, thresholds and zero automatic browser retries. They are not reported as successful initial runs.

Change-specific strict OpenSpec validation passes. Repository-wide strict validation has the same pre-existing `cart-api-e2e-tests` failure observed at baseline (its Purpose is still an archive-generated placeholder, promoted to a failure by strict mode); 23 items pass and that one fails before archival. No unrelated spec was changed to conceal it. After applicable verification completed, the change was archived with its specification promoted; archive validation and the retained repository-wide warning are recorded in verification evidence.

## 12. Discovered and resolved defects

| Trigger / defect                                                                            | Fix and verification                                                                                                                              |
| ------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| Checkout clicked twice while preview validation is pending                                  | Synchronous in-flight guard spans validation and creation; TDD red cases then passing duplicate-submit tests                                      |
| Editing delivery fields after a successful preview                                          | Invalidate stale summary and revalidate required delivery values before creation                                                                  |
| Narrow cart/checkout with long fixture product names                                        | Explicit bounded grid tracks/minimum widths; real purchase overflow assertion                                                                     |
| Catalog grows enough pages to overflow Safari at 320/375px                                  | Wrap pagination and product actions without removing items or using forced clicks                                                                 |
| Mobile filter helper observes intermediate streamed markup                                  | Wait for the control dictated by configured viewport; preserve real UI interaction                                                                |
| Repeated serialization retries immediately compete again                                    | Bounded jitter, existing Serializable isolation and three-retry budget; fake-clock spacing/exhaustion tests and measured partial load improvement |
| Axe contrast/name/semantics/target findings                                                 | Narrow styling/label/markup corrections, page-specific real browser assertions                                                                    |
| Missing straightforward storefront security headers                                         | Next response hardening plus actual browser header/reflected-input checks                                                                         |
| k6 treated 5xx or failed prerequisites as ordinary rejection; sessions expired in long runs | Explicit status classification, bounded diagnostics, prerequisite checks, token refresh and unconditional post-write verification                 |

Serialization exhaustion still produces unexpected checkout failures at measured concurrency. That remaining defect is not marked resolved by the jitter mitigation.

## 13. Remaining limitations and debt

Missing CSP, open production/tooling dependency advisories, auth abuse controls, broader CSRF review, shared guard/repository coverage, frontend server/admin error branches, surviving mutations and manual accessibility testing remain prioritized work. No machine-readable OpenAPI runtime schema exists, so explicit contract assertions do not prove complete schema drift detection. Local Docker/WebKit system libraries were unavailable; production CI provides those executed boundaries. Native benchmark host allocations are not dedicated/container resource guarantees. Maximum sustainable throughput is unproven. The interrupted soak is not counted; the complete 1830-second rerun is retained separately and remains a strict-threshold failure.

## 14. Changed files and architectural decisions

Changes are scoped to test/spec/report files, measured Jest floors, small observable UI/security corrections, the shared serialization retry delay and isolated quality tooling. No service boundary, database constraint, isolation level, payment security policy or production deployment architecture was replaced. `package-lock.json` records the added fast-check, axe and Stryker tooling in CI-compatible form.

Key paths: `apps/api*/`, `apps/web/specs/`, `apps/web-e2e/`, `libs/infrastructure/database/src/database/transaction.service.ts`, `deploy/k6/commerce.js`, `deploy/quality/`, `tools/quality/`, `.github/workflows/{quality-extended,security-analysis}.yml`, `stryker.config.mjs`, `docs/testing/` and the OpenSpec change. Exact review scope is the PR Files changed tab or `git diff --stat c6ec74b..HEAD`.

## 15. Pull request

[PR #6 — comprehensive ShopVN quality engineering](https://github.com/hungnguyendz9913/e-commerce-platform/pull/6). Do not merge automatically. The review must include the capacity and security limitations above, even when the smoke/regression workflows are green.

## 16. Recommended next engineering work

1. Design a contention fix using measured checkout/payment transaction and SSI/query evidence; retain isolation and conservation guarantees. Rebenchmark on dedicated resources with per-operation budgets and repeated trials.
2. Remediate critical/high production and tooling advisories, including the three newly affected moderate test-tool entries; extend explicit regression policy to development tooling and retire only resolved baseline entries.
3. Design nonce-based CSP with Next rendering/cache implications and application auth abuse controls; broaden cookie-mutation CSRF verification.
4. Raise Jest coverage through meaningful repository/auth/admin/server failure cases and kill the high-value remaining regex/eligibility mutants.
5. Add manual screen-reader/zoom/focus restoration assessment and a machine-readable API contract for actual schema drift validation.
