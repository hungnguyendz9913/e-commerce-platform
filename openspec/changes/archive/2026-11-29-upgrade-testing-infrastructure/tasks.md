## 1. Explore and Specify

- [x] 1.1 Audit main against specifications, prior changes, test inventory, and deployment CI. Record executed counts and coverage before selecting gates.
- [x] 1.2 Validate and review the proposal, design, spec delta, and task checklist before implementation.

## 2. Apply

- [x] 2.1 Implement schema migration, database guard, and reusable account, catalog, voucher, and cart fixtures.
- [x] 2.2 Exercise real API business behavior, including persisted totals, immutable snapshots, and pending online payment records.
- [x] 2.3 Verify access policies and session lifecycle, parallel last-stock, same-cart, last-voucher, inventory-adjustment, and duplicate-cancellation cases.
- [x] 2.4 Verify real database retry and rollback after order or later write failures, including voucher redemption.
- [x] 2.5 Exercise customer and administrator browser journeys against the real stack and preserve responsive and access assertions.
- [x] 2.6 Wire contract, integration, browser, smoke, coverage, and benchmark checks into CI with diagnostic artifacts and cleanup.
- [x] 2.7 Document local commands, coverage, requirements traceability, supported payment behavior, and troubleshooting. Record any production fixes in this change.

## 3. Verify and Archive

- [x] 3.1 Run lint, typecheck, builds, Jest, HTTP contracts, database integration, and browser suites.
- [x] 3.2 Repeat contention scenarios and verify committed database invariants.
- [x] 3.3 Verify production Compose with smoke and browser tests, and record k6 results after functional checks.
- [x] 3.4 Publish a feature branch and PR, verify GitHub Actions, and address failures.
- [x] 3.5 Review implementation against the change, validate OpenSpec, and archive after acceptance criteria are satisfied.

## Verification evidence

- GitHub Actions passed the quality, PostgreSQL integration, and production Compose jobs. The Compose job ran the HTTP and SMTP smoke test, all three browser projects, and the k6 catalog benchmark. [Production Docker run](https://github.com/hungnguyendz9913/e-commerce-platform/actions/runs/46281849660)
- The nine PostgreSQL contention and rollback cases passed five repeats. The four browser business cases passed three WebKit repeats after the quantity and order display fixes.
- The independent review verified the test isolation design and identified two follow-up fixes. The TLS fixture proxy binds to loopback, and product edits preserve stock when inventory inputs are unchanged.
