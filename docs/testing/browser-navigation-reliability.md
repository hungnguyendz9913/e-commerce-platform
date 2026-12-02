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

The order-history detail Link opts out of speculative prefetch. It still performs a real client navigation and the existing journey still verifies the product, quantity, delivery information, cancellation and stock restoration. This avoids the speculative route-entry path implicated by the reproduced blank detail page. The tradeoff is an on-demand route request on the first history click. Other routes and authentication behavior are unchanged.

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

The login change concerns client interaction readiness; authentication policy is unchanged. No API, database, payment policy, transaction boundary, dependency or global coverage threshold changes are included. This repair does not resolve the previously documented load-capacity or dependency/CSP debt.
