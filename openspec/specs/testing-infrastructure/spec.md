# Testing Infrastructure Specification

## Purpose

Define repeatable quality checks for ShopVN business rules, PostgreSQL transactions, browser workflows, and production deployments.

## Requirements

### Requirement: Isolated PostgreSQL test execution

The integration suite SHALL use the real Nest API and Prisma repositories against a disposable PostgreSQL test database prepared with the deployed migrations.

#### Scenario: An unsafe database target is provided

- GIVEN a database connection that fails the test runner's isolation checks
- WHEN a developer starts the integration suite
- THEN the runner rejects it before migrations or cleanup can execute.

#### Scenario: The suite starts against an empty test database

- WHEN the integration runner prepares its PostgreSQL database
- THEN it applies production migrations and deterministic fixtures
- AND its results are repeatable with the same scenario inputs.

### Requirement: Application business rules

The test suites SHALL verify persisted behavior for account lifecycle and roles, catalog CRUD and queries, cart mutations, checkout and voucher calculations, order ownership and transitions, inventory restoration, and supported payment creation.

#### Scenario: A customer checks out at a changed price with a valid voucher

- GIVEN an authenticated customer has a cart item whose catalog price changed and a usable voucher
- WHEN checkout completes
- THEN the order amounts and immutable item snapshots reflect the current price and discount
- AND the cart, stock movement, and voucher redemption reflect a single completed order.

#### Scenario: A request fails validation or access policy

- GIVEN a request with invalid input, insufficient stock, an unavailable voucher, an invalid order transition, or missing ownership or privileges
- WHEN the corresponding API operation is performed
- THEN it returns the documented rejection
- AND the affected business records remain unchanged.

#### Scenario: Online payment is selected at checkout

- WHEN checkout succeeds with MoMo or VNPay
- THEN the persisted payment and order represent a pending payment for the order total
- AND the tests document that provider outcomes and callbacks require a separate implementation.

### Requirement: Database transaction invariants

The integration suite SHALL verify transaction rollback, retry, stock, voucher, cart, and cancellation invariants with concurrent PostgreSQL transactions.

#### Scenario: Two requests contend for the same resource

- GIVEN concurrent requests compete for the last stock unit, the same active cart, or the final voucher redemption
- WHEN the requests complete
- THEN exactly one successful checkout commits for the resource under contention
- AND the committed rows show no negative inventory, duplicate order, or excess redemption.

#### Scenario: A write fails inside checkout

- GIVEN a database write fails after earlier checkout writes
- WHEN checkout aborts
- THEN the cart remains active and inventory, orders, items, payments, and redemptions retain their pre-request state.

#### Scenario: Checkout overlaps another inventory write or cancellation is repeated

- WHEN concurrent writes force a serialization conflict or contend to cancel an eligible order
- THEN retry observes committed stock changes
- AND a cancellation restores stock and records history at most once.

### Requirement: Browser journey and deployment verification

The browser suites SHALL perform customer purchases and administrative mutations against the real web, API, and PostgreSQL stack.

#### Scenario: Customer and administrator complete commerce flows

- WHEN the customer registers or signs in, finds a product, adjusts the cart, and places a COD order
- THEN the customer sees the correct order details and allowed cancellation behavior
- AND an authenticated administrator can manage a product, stock, and order status through the storefront UI.

#### Scenario: A required test fails in CI

- WHEN Jest, HTTP contracts, PostgreSQL integration, browser verification, or the deployment smoke test fails
- THEN the corresponding CI job fails
- AND available test reports, coverage, browser traces, screenshots, and service diagnostics are retained.

### Requirement: Coverage and performance evidence

CI SHALL measure and enforce statement, branch, function, and line coverage floors derived from executed baseline measurements, with priority given to critical implemented modules.

#### Scenario: A developer runs the repeatable benchmark

- GIVEN the isolated seeded stack has passed functional verification
- WHEN the k6 baseline runs
- THEN it records latency and request failure rates for the selected public catalog reads.

### Requirement: Deterministic browser navigation readiness

The browser suite SHALL verify refreshed payment state and customer order details using relevant document, response and visible business-state readiness while preserving existing outcome assertions and browser projects.

#### Scenario: A payment result is refreshed

- **WHEN** the browser refreshes an existing failed payment result
- **THEN** it verifies the authoritative failed state and retry on the same order
- **AND** readiness is not satisfied by a URL change alone

#### Scenario: A customer opens a newly created order

- **WHEN** the customer follows the order-history detail action
- **THEN** the application renders that order's actual product, quantity and delivery information
- **AND** an empty main region or failed detail response fails verification

#### Scenario: A navigation regression is investigated

- **WHEN** a repeated production browser check fails
- **THEN** it retains navigation/request diagnostics and failure artifacts without credentials
- **AND** automatic retries, increased global timeouts or removed assertions do not conceal the failure

### Requirement: Login hydration readiness

The login form SHALL accept credentials only after its client event handlers are attached, so early interaction cannot be discarded during hydration.

#### Scenario: Login JavaScript has not hydrated

- **WHEN** the server-rendered login form is visible before hydration
- **THEN** its credential inputs and submit action are disabled
- **AND** hydration enables ordinary credential entry and login without changing authentication policy

### Requirement: Matched browser verification runtime

The browser checks SHALL use a pinned Playwright release containing the Linux WebKit networking correction and an official container matching that installed release.

#### Scenario: The browser verification dependency changes

- **WHEN** the test runtime is updated to correct an upstream browser networking defect
- **THEN** the lockfile and official container use the same Playwright release
- **AND** all existing browser projects, business assertions, accessibility rules, worker counts, time budgets and zero automatic retries are preserved

#### Scenario: A runtime correction is verified

- **WHEN** the corrected runtime completes production verification
- **THEN** the complete browser matrix and the separate required repetition stage must both pass
- **AND** previously observed failures remain documented alongside the new executed results

### Requirement: Server-rendered catalog filter navigation

Catalog filter links SHALL navigate through their rendered GET URLs and preserve the active search query when selecting or clearing a filter.

#### Scenario: A customer selects a category after searching

- **WHEN** the customer clicks a rendered category filter on a search-results page
- **THEN** the browser loads the category-and-search URL and its matching product results
- **AND** verification retains the actual pointer click and existing order, cancellation and stock assertions without a test-side navigation fallback

### Requirement: Authenticated navigation and accessibility reliability

The storefront and browser suite SHALL allow the authenticated cart mutation and subsequent route transition to complete without competing stale navigation, and SHALL verify the requested destination's actual content and existing accessibility policy.

#### Scenario: A customer adds an item and immediately navigates

- **GIVEN** an authenticated customer viewing an available product
- **WHEN** the real add-to-cart UI commits the mutation and the customer proceeds to another authenticated destination
- **THEN** the persisted cart reflects the requested item and quantity
- **AND** the requested destination renders its correct content without a late product-page navigation overriding it
- **AND** the regression preserves actual user interaction and does not use arbitrary sleeps or fallback navigation to conceal a defect

#### Scenario: Authenticated accessibility verification

- **WHEN** the cart, checkout, account overview, profile, payment result and order detail accessibility tests run on the configured five browser profiles
- **THEN** each scan verifies the intended route and required visible business state before evaluation
- **AND** the existing axe rules, browser profiles and violation assertions remain unchanged
- **AND** all six authenticated scenarios participate in the independent repetition gate

### Requirement: Reproducible production verification

Production verification SHALL make its input tree and runtime identifiable, execute equivalent essential checks on PR and main, and preserve failure evidence without automatic retries or relaxed gates.

#### Scenario: An identical candidate tree is verified repeatedly

- **WHEN** the same candidate is verified in independent disposable production runs
- **THEN** the report identifies the tested commit/tree, runtime versions and relevant container identities
- **AND** all configured browser cases and the separate repetition stage pass twice before acceptance
- **AND** every unexpected failure remains visible and blocks acceptance until investigated

#### Scenario: A previously intermittent browser failure is corrected

- **WHEN** the correction is proposed for acceptance
- **THEN** each of the two reported scenarios passes at least thirty independent executions on each of WebKit and Mobile Safari
- **AND** the configured two workers, 45-second test budget and zero retries are preserved
- **AND** the full suite, existing business invariants and accessibility policy remain enforced

#### Scenario: A candidate is queued or manually reverified

- **WHEN** a production verification is triggered for a pull request, merge-group candidate, main push or manual reproduction
- **THEN** the same essential production jobs run with failure artifacts retained
- **AND** any branch-protection or merge-queue configuration gap and any deliberate extended-quality scheduling exception are documented
