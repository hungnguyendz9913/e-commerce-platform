# Update the browser network runtime

## Why

The final documentation-head run 46812933635 passed all 269 full browser cases, but its required repetitions passed 74/75: WebKit failed a product navigation with an internal error after several route fetches failed together. The current Playwright 1.60.0 WebKit bundle contains libsoup 3.6.5. Upstream Playwright issue 42803 documents a Linux WebKit network-process defect in that version and its fix in Playwright 1.64. This is a relevant runtime correction; the CI trace alone does not prove the exact native crash.

## What Changes

- Pin the Playwright test dependency to 1.64.1 and retain the matching official container selected from the installed version.
- Verify the updated bundle contains the fixed networking library and retain all browser projects, assertions and accessibility rules.
- Re-run the complete matrix and required repetitions; document the latest outcome without concealing the earlier failure.

## Non-goals

No application, authentication, payment, database, worker-count, timeout, retry or coverage-policy changes. No unrelated dependency upgrades.
