## Evidence and decisions

Base is main ac26031. The post-merge production job 143189216130 has 262 passing and two failing cases; its tree equals the verified PR tree. Firefox's status polling continues with 200 responses during reload's load-event wait. Mobile's order detail receives its RSC response, but the main region is empty and no new order-detail API request follows the history click before the five-second assertion fails. These observations locate the failure boundary, not a proven framework root cause.

Preserve production HTTPS cookies, Caddy routing, all five browser projects, zero retries and existing coverage gates. Reproduce with bounded repeat-each runs and use actual application state as readiness. Any bundler, transport or navigation change needs comparison evidence; do not infer a fix merely from an upstream issue report. Retain failure traces and request/page-error diagnostics without credentials.

## Verification

Validate this change before implementation. Run focused deterministic regressions, affected unit/type/lint checks and production browser verification. Repeat the two journeys across the browser projects; a repetition count is not a count of new unique tests. Report any native/container boundary differences. Archive only after verification.

## Reproduction and comparison

A native production build behind Caddy HTTPS reproduced the mobile history-to-detail blank region once in 48 executions (eight repetitions of each of two journeys on Chromium, Firefox and mobile Chromium). The checkout result had already fetched the order; the failed later client navigation did not mount detail content. Compare disabling speculative prefetch on mutable private order-detail links, with the actual click, route and field assertions unchanged. Treat this as a targeted workaround to be validated, not a confirmed upstream framework diagnosis.

## Additional full-matrix evidence

Run 46809542684 passed the original journeys and revised pending-image regression in all five profiles, but found an early WebKit login interaction losing the email value while password entry survived. The form accepts input before hydration attaches its controlled-state handlers. Disable credential controls in server markup and enable them after hydration, with a server-render/hydration regression. A separate Firefox home accessibility failure hangs during the initial axe script evaluation; investigate it without excluding rules or browsers, adding retries or changing global timeouts.
