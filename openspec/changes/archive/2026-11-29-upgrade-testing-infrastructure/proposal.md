## Why

ShopVN has Jest coverage for domain services and React components, Playwright HTTP contracts with stubbed providers, responsive browser checks, and a production Compose smoke test. Those checks leave gaps in PostgreSQL transaction behavior and the complete customer and administrator browser flows. The current quality job also omits the Playwright suites.

## What Changes

- Add real PostgreSQL integration tests with migrations, deterministic data, isolated fixtures, and safeguards for the test database.
- Verify account, catalog, cart, checkout, voucher, order, inventory, and supported payment behavior through the application.
- Exercise overlapping checkout and cancellation transactions, full rollback, and serialization retries.
- Run customer and administrator Playwright journeys against the production web and API stack.
- Gate CI on each test layer and measured coverage, retain diagnostic artifacts, and add a bounded k6 catalog benchmark.

## Capabilities

### New Capabilities

- `testing-infrastructure`: Reproducible test environments, commerce and transaction regression coverage, browser workflow verification, CI quality gates, and an optional performance baseline.

### Modified Capabilities

- `auth`: Make password reset and session revocation a single conditional transaction.
- `cart`: Return product information needed to render the current cart.
- `checkout`: Reject absent or malformed delivery objects at the API boundary.
- `api-shared-libraries`: Preserve Nest dependency metadata in the compiled Prisma transaction provider.
- `storefront-product-catalog`: Enable purchase controls after hydration so the first quantity edit reaches the cart API.
- `admin-frontend`: Wire the order list, detail, and permitted status changes to the implemented administrative API.

## Impact

The change affects the Nx test projects, GitHub Actions, disposable deployment fixtures, and local developer commands. Production fixes discovered during verification require a corresponding behavior delta. Online checkout currently creates pending MoMo and VNPay records with placeholder URLs. Provider processing, payment results, and webhook authentication and idempotency are outside the implemented payment surface. The inventory UI can update stock through the product edit API, which is the implemented inventory mutation path.
