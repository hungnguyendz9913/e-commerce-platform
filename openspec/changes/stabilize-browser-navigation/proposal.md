# Stabilize browser navigation verification

## Why
The identical file tree passed all 264 PR browser cases but the main push failed two journeys: Firefox waited indefinitely for the payment-result reload load event, while mobile Chromium committed an order-detail navigation with an empty main region and no order API request. HTTP and database suites passed. The saved traces require a reproducible diagnosis rather than automatic retries or higher timeouts.

## What Changes
- Repeat the affected customer/payment journeys against a production build and retain bounded navigation diagnostics.
- Correct application/runtime navigation behavior where reproduction identifies a defect.
- Synchronize tests with the relevant response and visible business state, preserving every existing payment, order and stock assertion.
- Verify the complete desktop/mobile matrix and repeat affected journeys without automatic retries.

## Non-goals
No payment, transaction, authentication policy, database schema or unrelated dependency changes. Do not suppress failures, remove engines, raise global timeouts or retry a failed suite until it happens to pass.
