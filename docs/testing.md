# Testing ShopVN

Use Node.js 22, npm, and Docker Compose v2.24.4 or later. From the repository root, install dependencies and generate the Prisma client.

```bash
npm ci
DATABASE_URL=postgresql://build:build@localhost:5432/build npm run db:generate
npm run lint
npm run typecheck
npm run test:coverage
npm run test:contract
```

| Layer | Command | Execution boundary |
| --- | --- | --- |
| NestJS unit and React component | `npm run test:coverage` | Jest with per-domain API floors and a web-wide floor |
| HTTP contracts | `npm run test:contract` | Playwright requests to Nest controllers with stubbed providers |
| PostgreSQL integration | `npm run test:integration` | Nest AppModule, real guards, Prisma, and PostgreSQL with test-only email delivery |
| Browser E2E | `npm run e2e` | Chromium, Firefox, and WebKit against the web, API, and database |
| Deployment smoke | `node deploy/smoke-test.mjs` | Production Compose, seeded catalog, authentication, and Mailpit |
| Performance | `k6 run deploy/k6/catalog.js` | Bounded public catalog reads on a disposable stack |

## PostgreSQL integration

```bash
docker compose -f deploy/compose.integration.yml up -d --wait
export SHOPVN_TEST_DATABASE_URL=postgresql://shopvn_test:shopvn-test-only@127.0.0.1:55432/shopvn_test
npm run test:integration
npm run test:integration -- contention.spec.ts --repeat-each=5
docker compose -f deploy/compose.integration.yml down
```

The runner requires a loopback PostgreSQL connection. Use a dedicated `shopvn_test` database role that owns a disposable database named `shopvn_test` or `shopvn_test_<suffix>`. The suffix accepts lowercase letters and digits, and multiple underscore-delimited segments. The runner verifies the connected database, current role, and database owner before migration or cleanup. It takes a PostgreSQL advisory lock for the suite and truncates a fixed list of application tables between tests. Always use a disposable database with no data you want to retain.

The suite generates a temporary JWT signing key and applies Prisma production migrations. Fixtures create new accounts through the API and seed only the data each case needs. The checkout contention tests coordinate overlapping PostgreSQL transactions and assert committed row state, including stock, cart status, order items, voucher redemptions, and cancellation history. The fault tests abort actual PostgreSQL writes and verify full rollback. The password recovery integration test captures outgoing reset email at the delivery boundary. Production smoke uses real SMTP delivery to Mailpit.

## Browser and production smoke

Use a dedicated Compose project and database. The browser fixture requires the database name `shopvn_browser_test` before it creates a test administrator.

```bash
export COMPOSE_FILE=compose.production.yml:deploy/compose.smoke.yml
export COMPOSE_PROJECT_NAME=shopvn-browser-test
export POSTGRES_USER=shopvn POSTGRES_DB=shopvn_browser_test
export POSTGRES_PASSWORD=shopvn-test-only JWT_SECRET=shopvn-local-browser-fixture-signing-key
export COMPOSE_PROFILES=tls BASE_URL=https://localhost
export PAYMENT_MOCK_SIGNING_SECRET="$(openssl rand -hex 32)"

npx playwright install --with-deps chromium firefox webkit
docker compose up -d --build --wait --wait-timeout 180
docker compose exec -T postgres psql -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB" < deploy/smoke-fixture.sql
docker compose exec -T postgres psql -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB" < deploy/browser-fixture.sql
node deploy/smoke-test.mjs
npm run e2e
mkdir -p test-output/k6
k6 run --summary-export=test-output/k6/catalog.json deploy/k6/catalog.js
docker compose down -v --remove-orphans
```

The browser suite uses HTTPS through the production Caddy profile so every engine accepts production Secure cookies. The local test configuration permits the stack’s self-issued certificate only for the loopback test origin. The HTTP smoke and k6 checks still use the direct loopback web port. Existing responsive checks use a database-backed product. Each customer purchase uses a separate account and product. The administrator suite verifies product creation and inventory updates, then checks admin order status changes and the customer's view of the committed status. API calls in fixtures arrange data. The browser drives the workflows through the UI.

The k6 script defaults to the stack above and permits a loopback override with `SHOPVN_K6_BASE_URL`. Run it after the functional checks. Its catalog latency guard catches severe regressions on the test stack. Compare measurements only across similar runners and fixture sizes.

## Coverage gates

Jest records statements, branches, functions, and lines for application source, including files that receive no test execution. The baseline below was measured at main commit `524064e`. Playwright runs and k6 have separate reports, so a passing PostgreSQL or browser test does not change a Jest coverage percentage.

| Jest target | Statements | Branches | Functions | Lines |
| --- | ---: | ---: | ---: | ---: |
| API baseline | 72.35% | 51.61% | 58.18% | 72.26% |
| API after upgrade | 72.50% | 51.71% | 58.49% | 72.41% |
| Web baseline | 35.86% | 33.81% | 34.13% | 36.62% |
| Web after upgrade | 38.37% | 38.34% | 36.15% | 39.21% |

| Gated source | Minimum statements | Minimum branches | Minimum functions | Minimum lines |
| --- | ---: | ---: | ---: | ---: |
| Authentication | 85% | 74% | 74% | 85% |
| Checkout, including payment record creation | 88% | 57% | 77% | 88% |
| Inventory | 93% | 73% | 93% | 93% |
| Orders | 67% | 39% | 58% | 67% |
| Vouchers | 59% | 42% | 47% | 58% |
| Remaining API files | 64% | 41% | 48% | 64% |
| Web | 34% | 32% | 33% | 35% |

Jest applies the API global floor to files outside the separately gated domains. The lower floors for the web, order, and voucher code reflect the measured component and unit branch coverage. Their main integration paths have additional PostgreSQL and browser assertions.

## Verification record

| Suite | Baseline passed | Passed after upgrade |
| --- | ---: | ---: |
| API Jest | 149 | 152 |
| Web Jest | 48 | 55 |
| HTTP contracts | 113 | 113 |
| PostgreSQL integration | 0 | 30 |
| Browser executions across Chromium, Firefox, and WebKit | 147 | 159 |

The nine transaction cases passed five repeats on PostgreSQL 17.12. They verified last-unit checkout, duplicate submissions for one cart, final voucher use across separate products, order and voucher rollback, retry at statement and commit, overlapping inventory changes, and duplicate order cancellation.

The local k6 run used production Next and Nest builds, PostgreSQL 17.12, and the seeded catalog. It completed 101 iterations and 204 requests in 20 seconds with zero HTTP failures or dropped iterations. The observed p95 was 235.02 ms for the catalog list and 140.35 ms for product detail. The fixture size and runner constrain comparisons to other environments.

The production Compose CI benchmark also completed 204 requests with zero HTTP failures and dropped iterations. Its p95 was 14.84 ms for the list and 18.05 ms for detail on the GitHub runner. [Production Docker run](https://github.com/hungnguyendz9913/e-commerce-platform/actions/runs/46281849660)

## Requirements and payment scope

| Requirements | Verification |
| --- | --- |
| SRS 3.1–3.2, auth, users | Registration, duplicate emails, valid and invalid login, role policy, ownership, expiry, logout, password reset and token reuse |
| SRS 3.3 and 3.7, products, inventory | Catalog search, filters, page order, stock, admin product CRUD and inventory movements |
| SRS 3.4–3.5, cart, checkout, vouchers | Cart mutations and failures, price changes, COD, totals, immutable item snapshots, delivery and voucher validation, limits and rollback |
| SRS 3.6, orders, admin | History, detail, ownership, valid and invalid status changes, cancellation and inventory restoration |
| SRS 3.8, demo payments | COD, simulated gateway outcomes, signed webhooks, retries, deadlines, checkout reservation release and admin/customer payment status |

The PostgreSQL payment tests verify exact amount and currency validation, event deduplication, a cancellation race, timeout and late callbacks, retry contention, lost delivery recovery, and rollback after a deliberate charge-write failure. The browser suite exercises checkout and the signed mock gateway on Chromium, Firefox, and WebKit as part of the isolated production Compose job. The simulator performs no financial transactions.

## Reports and troubleshooting

- Jest JSON and coverage are in `apps/api/test-output/jest` and `apps/web/test-output/jest`.
- Playwright HTML reports, JUnit, and retained failure artifacts are in `apps/api-e2e/test-output/playwright`, `apps/api-e2e/test-output/integration`, and `apps/web-e2e/test-output/playwright`.
- A failing PostgreSQL connection may indicate that another local service is already using port 55432. Set `SHOPVN_TEST_POSTGRES_PORT` for Compose and update `SHOPVN_TEST_DATABASE_URL` to use the same port.
- If the database is already in use, wait for the other test run or create a dedicated database with a different permitted suffix.
- Set `SHOPVN_TEST_API_ERRORS=1` to include integration API errors while debugging a failed case.
- The browser and Compose job runs on Ubuntu 24.04 to match the Playwright 1.60 system dependency packages.
- Use `docker compose ps -a` and `docker compose logs postgres migrate api web mailpit` to diagnose a deployment failure. Open a failed browser trace using `npx playwright show-trace <trace.zip>`.
