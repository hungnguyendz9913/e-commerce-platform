## Context

The SRS, SDD, API documentation, and testing policy call for verification across unit, API, and browser boundaries. Archived changes already cover HTTP contracts and checkout orchestration. This change starts at main commit `524064e` and preserves those suites and the production Docker smoke workflow. The authoritative starting point for executable scenarios is the API and storefront behavior in that commit.

## Decisions

### PostgreSQL integration

Keep the real Nest application, guards, repositories, Prisma adapter, and PostgreSQL. Use a separate Playwright configuration in the API test project for integration. The runner provisions a fresh schema with Prisma migrations in an explicitly configured, loopback-only disposable PostgreSQL test database. Test cases reset their fixture data under the test runner's database safety guard. The database suite runs with one worker, and contention cases create their own overlapping transactions with observable synchronization and bounded failure time. Fixtures create isolated accounts and products. Fault cases fail a real database write in a disposable database and assert committed state from outside the transaction.

The suite runs as `npm run test:integration` using `SHOPVN_TEST_DATABASE_URL`. Fixture helpers live in `apps/api-e2e/src/integration/support`. Concurrent and functional specs share that fixture setup.

### Browser workflows and deployment smoke

Run existing responsive and route checks in Playwright and add customer and administrator journeys against the full stack. Browser tests use seeded stock and a fixture-only administrator. Use API setup calls where they arrange resources and keep assertions and workflow actions at the UI boundary. The deployment job runs the established HTTP/SMTP smoke check and the browser suite on the same disposable Compose stack. Use `BASE_URL=https://localhost` through the Caddy TLS profile for browser checks. The loopback stack can use a self-issued certificate, and the local Chromium executable can be configured.

### Verification and CI

Run independent Jest and HTTP contract, PostgreSQL integration, and production stack jobs. Use the existing xUnit and coverage reports alongside Playwright reports and service logs. Establish Jest statement, branch, function, and line floors from full-source coverage on the starting commit. Include focal gates for the critical implemented domain code where there is sufficient baseline evidence to set and maintain a floor. Give coverage exclusions only to tests, generated files, and non-executable declarations. A k6 case uses seeded public catalog endpoints on a disposable stack after functional gates pass.

## Risks and Mitigations

- Isolation mistakes can destroy application data. Require a dedicated local role and test database and limit reset to the verified test connection.
- Retried transactions can make timing-dependent tests pass accidentally. Synchronize on transaction checkpoints and assert the retry and final committed invariants.
- Browser workers can interfere if they share writable resources. Give each journey its own accounts and mutable products, and keep fixed responsive fixtures read-only.
- An unavailable local container runtime or browser binary limits local verification. Use native PostgreSQL and installed Chromium where available, then check the production workflow on GitHub Actions.
