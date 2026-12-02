# Browser navigation reliability

Base: main `ac26031`, after PR #6. [PR #7](https://github.com/hungnguyendz9913/e-commerce-platform/pull/7) preserves all browser engines, existing order/payment assertions, two workers, the 45-second test budget and zero automatic retries.

## Executed diagnosis

The [main push run](https://github.com/hungnguyendz9913/e-commerce-platform/actions/runs/46801620237) passed 262 cases and failed two: Firefox's payment-result reload waited for `load` until the test timed out; mobile Chrome's order-history detail navigation left the main region empty. The merged file tree equaled the passing PR tree. Traces show successful payment-status polling during the Firefox wait. In the mobile case, checkout had previously fetched the correct order, but no new detail fetch followed the later history click before the assertion failed.

A native production build behind Caddy HTTPS reproduced the mobile blank detail page. It used dedicated PostgreSQL 17.12, Node 24.22.3, Caddy 2.11.9 and matching Playwright Chromium/Firefox versions. This is supplementary native evidence; production containers and WebKit are verified separately in CI.

| Executed run                                                 | Browser executions | Result                                        |
| ------------------------------------------------------------ | -----------------: | --------------------------------------------- |
| Unchanged main journeys, eight repetitions on three projects |                 48 | 47 passed, one mobile blank-detail failure    |
| Same journeys with order-history detail prefetch disabled    |                 48 | 48 passed                                     |
| Controlled pending image with original reload wait, Firefox  |                  1 | Failed at the unchanged 45-second test budget |
| Same pending-image workflow with corrected reload readiness  |                  1 | Passed; test body 4.3 seconds                 |
| Three journeys before WebKit adjustment, eight repetitions   |                 72 | 72 passed; zero skipped/flaky, 162.33 seconds |
| Revised readiness check, one execution on three projects     |                  3 | 3 passed                                      |
| Unchanged home accessibility, twenty Firefox repetitions     |                 20 | 20 passed                                     |

[Machine-readable native evidence](evidence/browser-navigation.json) retains actual Playwright stats and project counts. Repetitions are not additional unique tests. The comparison supports the narrow prefetch mitigation; it does not establish the exact upstream Next.js defect or guarantee that every future navigation will succeed.

## Changes and rationale

The order-history detail Link opts out of speculative prefetch. It still performs a real client navigation and the existing journey still verifies the product, quantity, delivery information, cancellation and stock restoration. This avoids the speculative route-entry path implicated by the reproduced blank detail page. The tradeoff is an on-demand route request when the detail route is not already cached. That order-history mitigation does not change other routes or authentication behavior.

Payment-result refresh waits for `domcontentloaded`, then every caller retains its expected authoritative payment heading, order reference and retry/history assertions. A generic window `load` wait includes cosmetic resources that are not the readiness condition for a payment workflow. The new controlled case deliberately keeps a cosmetic image pending, proves the document remains `interactive`, verifies the failed heading, order reference and enabled retry button while the image remains pending, then releases it before the ordinary pointer retry and payment-success checks. A `finally` block also releases it if an earlier assertion fails. This demonstrates the synchronization issue; the image is synthetic and is not claimed as the exact resource responsible for the original CI failure.

A bounded automatic fixture attaches navigation diagnostics only on unexpected failures: lifecycle events, failed-request paths/status, outstanding request paths and basic document/main-region state. It retains at most 64 events and 128 outstanding requests; document evaluation has a one-second diagnostic bound. Queries, headers, bodies, cookies, storage and exception messages are deliberately omitted. The existing full traces, videos and screenshots remain available.

## CI verification and reproduction

Production CI runs the complete matrix, then three repetitions of the affected customer/payment journeys, pending-image regression, and the home/profile accessibility cases in all five projects. The repeated stage is a separate required verification step, never a retry of a failed stage. `SHOPVN_E2E_REPORT_DIR` gives it a distinct report directory so it cannot overwrite the first suite's evidence.

After preparing the disposable production stack using [the testing guide](../testing.md):

```bash
npm run e2e
SHOPVN_E2E_REPORT_DIR="$PWD/apps/web-e2e/test-output/playwright-reliability" \
  npx playwright test --config apps/web-e2e/playwright.config.ts --repeat-each=3 \
  --grep 'customer finds a product|a failed payment stays failed|payment result is ready|axe WCAG 2.2 AA home|axe authenticated profile'
```

All 27 customer component cases, lint for nine projects and typecheck for eight projects passed locally. The complete new matrix has 269 configured browser executions (the original 264 plus the new case on five projects). CI additionally verifies 75 repeated executions in a separate report. The initial implementation run passed 267 cases but exposed two failures in the new synthetic test on WebKit/mobile Safari. The trace showed the pending image held up Playwright's pointer-stability wait after all document/business readiness assertions had passed. The revised regression proves readiness before releasing the image, then verifies ordinary pointer interaction. The next run again passed all navigation regressions, but found an early WebKit login interaction losing its email value and a Firefox timeout while injecting the axe script. The login form now renders credential controls disabled until hydration attaches its handlers. A server-render/hydration regression failed before the fix and passes after it; all 12 authentication checks pass. The unchanged Firefox home scan passed 20 native repetitions (38.54 seconds). Its exact CI evaluation stall is not established, so the home/profile accessibility cases are included in the required repetition stage with all rules unchanged. The [verified implementation run](https://github.com/hungnguyendz9913/e-commerce-platform/actions/runs/46811326300) on `a4f4ca1` passed all 269 full-matrix executions (278.03 seconds) and all 75 repeated executions (173.19 seconds), with zero skipped, flaky or unexpected results. The repeated cases each ran three times on Chromium, Firefox, WebKit, mobile Chrome and mobile Safari. This is executed evidence, not a guarantee against every future intermittent browser issue.

The same implementation passed lint, typecheck, 77 web Jest cases, 271 API Jest cases, 131 HTTP contracts, 47 PostgreSQL integration cases, deployment/authentication/SMTP smoke tests and the existing catalog latency thresholds. [Security analysis](https://github.com/hungnguyendz9913/e-commerce-platform/actions/runs/46811326265) also passed. Machine-readable evidence includes exact report stats and project counts; raw traces remain in GitHub Actions artifacts.

The login change concerns client interaction readiness; authentication policy is unchanged. No API, database, payment policy, transaction boundary or global coverage threshold changes are included. This repair does not resolve the previously documented load-capacity or dependency/CSP debt.

## Subsequent runtime verification

The final documentation-only head `cdf953c` exposed another failure in [run 46812933635](https://github.com/hungnguyendz9913/e-commerce-platform/actions/runs/46812933635): the full matrix passed 269/269, but repetitions passed 74/75. WebKit reported an internal error while opening a product page in accessibility setup, after several route requests failed together. This result supersedes any claim that the current PR head was entirely green; the earlier successful run remains historical evidence.

The installed Playwright 1.60.0 WebKit bundle contains libsoup 3.6.5. Upstream [Playwright issue 42803](https://github.com/microsoft/playwright/issues/42803) documents a Linux networking use-after-free fixed in libsoup 3.6.6 and included in Playwright 1.64. The trace is consistent with a network-process failure, but no native core dump establishes that exact stack here. The follow-up pins Playwright 1.64.1; its downloaded bundle reports libsoup 3.6.6. Only the three Playwright packages and their removed optional fsevents entry change in the lockfile. The matching official image is still selected from the installed version.

CI now verifies the exact package pin and fixed bundled library before running the unchanged browser checks. Inventory remains 269 cases. Typechecks and 131 HTTP contracts pass with the update. Native WebKit application execution is unavailable because the host lacks its multimedia libraries; bundle inspection is not counted as browser execution. The combined runtime and catalog correction is verified by the production run recorded below.

## Catalog filter correction

The [updated-runtime run](https://github.com/hungnguyendz9913/e-commerce-platform/actions/runs/46816179361) verified Playwright 1.64.1 and libsoup 3.6.6 in the official container, passed the full 269 cases, then passed 74/75 repetitions. A different WebKit case clicked a category link with the correct search-and-category href but made no navigation or request. This was not the earlier native networking error.

Catalog query filters and active-filter removal/reset now use ordinary anchors. Their server-rendered GET URLs, search preservation, accessible names and filtering behavior remain the same; the deliberate tradeoff is a document load instead of client-router navigation. Existing catalog component cases (4/4), web lint and typecheck pass. The end-to-end workflow still uses the actual pointer click and its original URL, product, order, cancellation and stock assertions. A fresh native production build passed 24 customer workflows (eight each on Chrome 156, Firefox 157 and mobile Chrome using Playwright 1.64.1), with zero skipped, flaky or unexpected results. The five-profile container verification is recorded below.

The runtime update also passed the extended quality workflow: mutation score 85.36 against the 80 gate, all eight commerce smoke workloads and committed invariants, restart recovery and the existing passive ZAP policy. This does not claim the previously documented capacity or advisory/CSP debt is resolved.

## Verified runtime and catalog correction

[Production run 46818463538](https://github.com/hungnguyendz9913/e-commerce-platform/actions/runs/46818463538) on `c8033a2` verified Playwright 1.64.1 and libsoup 3.6.6 in the matching official container, then passed all 269 full browser cases (reported 4.2 minutes) and all 75 required repetitions (reported 2.7 minutes). All five browser profiles, existing business assertions, accessibility rules, two workers, the 45-second test budget and zero automatic retries remain in effect.

The same source passed 77 web and 271 API Jest cases, 131 HTTP contracts, 47 PostgreSQL integration cases, lint, typecheck, production smoke and catalog latency checks. [Security analysis](https://github.com/hungnguyendz9913/e-commerce-platform/actions/runs/46818463473) and [extended quality](https://github.com/hungnguyendz9913/e-commerce-platform/actions/runs/46818463469) passed, including mutation score 85.36 against the 80 gate, commerce smoke invariants, restart recovery and the existing passive ZAP policy. Browser reports are retained in production-stack-reports artifact 15574367334.

The follow-up delta passed strict validation before implementation; archival preserves its requirement/scenario blocks. Earlier failed runs remain in this report and its machine-readable evidence. These bounded successful runs do not establish the exact upstream Next.js defect or the exact native crash stack, and do not guarantee the absence of every future intermittent browser issue.
