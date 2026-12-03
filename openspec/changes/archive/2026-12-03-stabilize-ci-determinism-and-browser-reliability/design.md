## Evidence and hypotheses

- [Passing main run](https://github.com/hungnguyendz9913/e-commerce-platform/actions/runs/46828613116), [failing same-commit run](https://github.com/hungnguyendz9913/e-commerce-platform/actions/runs/46840746449), [failed job](https://github.com/hungnguyendz9913/e-commerce-platform/actions/runs/46840746449/job/143320563544).
- `apps/web-e2e/src/accessibility.spec.ts` adds an item, observes the success message, and immediately calls `page.goto(route(purchase.id))`. `apps/web/src/components/commerce/add-to-cart-button.tsx` sets the message and calls `router.refresh()`. A pending refresh or earlier login redirect may compete with the destination navigation. Neither is a proven root cause until traces or a controlled reproduction establish ordering.
- [Prior investigation](../../../../docs/testing/browser-navigation-reliability.md) describes earlier distinct failures and fixes.

## Design and implementation sequence

1. Inspect failure artifacts, lifecycle events, request timing and document/route state. Preserve exact failures in the evidence report. Instrument only bounded, redacted state; never log credentials, headers, query strings, bodies or session contents.
2. Reproduce both failed authenticated scenarios on the pinned browser image and fresh disposable HTTPS production stack; retain baseline results. Compare normal and deliberately delayed relevant requests/refresh completion. Exercise the actual UI add-to-cart interaction and immediate user navigation, not a fallback that simply forces the destination.
3. Use meaningful synchronization: successful cart mutation, correct persisted cart state and correct destination content; a success toast or URL alone is insufficient. If refresh or login causes competing navigation, correct the application transition or remove unnecessary refresh only after verifying every dependent UI behavior. If fixture setup alone is defective, isolate fixture setup while retaining a separate regression of the original UI path. Do not replace failed assertions with retry loops.
4. Broaden the independent CI repetition filter to every authenticated accessibility route, preserving prior focused journeys. Add manual reproduction and merge-group event support without bypassing PR/main checks; merge queue use depends on repository settings. Compare actual tree and recorded runtime identity. Audit floating Node, Actions, base-image and service tags, pin or document an explicit reason, and retain lockfile installs. Evaluate essential extended-quality gate parity; expensive load/stress/spike/soak may remain scheduled or explicitly dispatched with documented criteria.
5. Run focused repetitions, full matrices and integration/quality gates; retain separate outputs for every run. No automatic rerun is considered a passing replacement for an earlier failed attempt. Record failures and investigate rather than counting only successful runs.

## Acceptance and release evidence

- Reproduce or explicitly document inability to reproduce the original failure after inspecting artifacts; do not label a conjecture confirmed.
- Both failed cases pass at least 30 independent executions each in WebKit and Mobile Safari (120 total), using two workers, 45-second budget, zero retries and matching official browser runtime. Use a fresh disposable stack for independent full verification runs and separate reports.
- Existing 269-case browser matrix (plus any new regressions) and expanded repetition gate pass on at least two independent production CI executions of the same final candidate tree. Required PR and post-merge checks must be green before release eligibility; a PR approval is not proof of post-merge results.
- Lint, typecheck, Jest coverage, contracts, PostgreSQL integration, smoke, catalog latency, security and applicable extended quality gates pass without reducing thresholds. Report exact versions, run IDs, counts, unresolved capacity/security debt and any environment limitations.
- Validate the OpenSpec change before archival. Keep every unverified task unchecked. No automatic merge.
