# Quality verification strategy

Use Node 22 and npm 10 (the production CI versions), `npm ci`, then `npm run db:generate` with a build-only database URL. A local Node 24 run is supplementary evidence, not a replacement for CI. On hosts that forbid Nx worker sockets, set `NX_ISOLATE_PLUGINS=false NX_DAEMON=false NX_NO_CLOUD=true`; this changes process orchestration, not assertions.

| Layer                   | Command                        | Boundary and purpose                                                                                                  |
| ----------------------- | ------------------------------ | --------------------------------------------------------------------------------------------------------------------- |
| Unit/component coverage | `npm run test:coverage`        | Full application source, including unexecuted files; Jest mocks isolate business decisions and UI effects             |
| Properties              | `npm run test:properties`      | Production checkout arithmetic/stock eligibility and voucher rules; fixed seed 20261201, 200 runs per property        |
| HTTP contracts          | `npm run test:contract`        | Real Nest controllers, DTO validation and role policies; stubbed services/authentication; no PostgreSQL guarantee     |
| PostgreSQL              | `npm run test:integration`     | Real AppModule, guards, Prisma, committed state, migrations, synchronized races and connection interruption           |
| Browser                 | `npm run e2e`                  | Production Next/Nest/PostgreSQL stack, three desktop engines plus Pixel 7 Chromium and iPhone 13 WebKit               |
| Accessibility           | `npm run test:accessibility`   | axe WCAG A/AA tags through 2.2, populated customer states, real admin login and keyboard focus                        |
| Mutation                | `npm run test:mutation`        | Selected critical source and decision ranges with Stryker/Jest/SWC, 80% enforced score                                |
| Dependency risk         | `npm run test:security`        | Actual production npm audit; fail on new high/critical package-advisory pairs against an explicit historical baseline |
| Performance             | `k6 run deploy/k6/commerce.js` | Dedicated API dataset, eight workloads, smoke/load/stress/spike/soak profiles, post-write state checks                |
| Recovery/security       | Extended quality workflow      | Disposable Compose API/database restart, SMTP smoke, passive ZAP, artifacts and unconditional teardown                |

## Fixtures and reproducibility

Use the existing integration database identity guard, dedicated role, migration preparation, advisory suite lock and fixed-table cleanup. Do not reuse a database that contains data you want to keep. Integration requires one worker per database. Repeat races with:

```bash
npx playwright test --config apps/api-e2e/integration.config.ts contention.spec.ts mock-payment.spec.ts security-resilience.spec.ts --repeat-each=5
```

The browser suite creates independent customers and mutable products. Its SQL administrator fixture requires the database name `shopvn_browser_test`. No automatic browser retries are enabled. HTML, JSON, JUnit, failure screenshots, traces and videos are retained. Browser actions must remain actionable; never use forced clicks to conceal mobile overflow or overlays. Accessibility scans use one independent page case rather than a long chain that obscures the failing page.

`fast-check` prints its seed, replay path and minimized counterexample on failure. Preserve that output. Replay the specific failing property, for example:

```bash
FC_SEED=20261201 FC_PATH='<path from failure>' npx nx test @e-commerce-platform/api --runInBand --testNamePattern='<failing test title>'
```

Generated money inputs are bounded whole-VND values within JavaScript's exact integer range. These properties do not prove arbitrary fractional currency arithmetic. The security suite additionally generates signed-body tampering cases. Property samples are not counted as separate Jest tests.

## Gates and execution cost

Keep existing lint, typecheck, full-source coverage, stubbed HTTP, PostgreSQL, production Compose, SMTP, desktop browser matrix and catalog k6 protection. Ratchet source/domain floors only after actual coverage measurements; never exclude uncovered source or substitute integration counts for Jest coverage.

Normal PR checks include production verification and fast security regressions. Mutation and the full commerce/security/recovery job run weekly/manual and on PRs that change the new verification tooling. A normal application-only PR does not add eight long benchmarks. Manual stress is bounded to available fixture users; soak runs one mixed workload for 30 minutes rather than eight sequential half-hour runs. Job timeouts and cleanup bound infrastructure lifetime.

A passing tool invocation and a clean security posture are separate claims. Known advisories, scan scope, remaining branch coverage gaps, untested combinations and capacity failures must remain visible in reports. Only archive the OpenSpec change after applicable verification is complete.
