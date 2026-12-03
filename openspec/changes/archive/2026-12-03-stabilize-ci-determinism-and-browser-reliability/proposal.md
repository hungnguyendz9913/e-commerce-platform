# Stabilize CI determinism and browser reliability

## Why

The final PR #7 head and its merge commit have identical file trees, yet main commit `c49ffc0` passed Production Docker run 46828613116 and failed run 46840746449 (267/269 browser cases). WebKit's authenticated populated-cart scan and Mobile Safari's authenticated profile scan both reported a destination navigation interrupted by a product-page navigation. The previous PR #6 main failure and PR #7 fixes establish a history of intermittent browser failures, not evidence that merging itself introduces a code change.

## What Changes

- Preserve and examine failing traces and reproduce the exact add-to-cart-to-destination sequence on the matching production runtime.
- Distinguish test synchronization from an actual storefront navigation/hydration defect; fix the smallest demonstrated cause, including application behavior where necessary.
- Verify all authenticated accessibility destinations, the existing customer/payment workflows and home accessibility in an expanded independent repetition gate.
- Establish repeatable CI runtime and merge validation, with explicit PR/main gate parity and documented exceptions for expensive extended profiles.
- Record tested commit/tree, runtime identity, run URLs, counts and every unexpected outcome; keep the change open until the acceptance criteria are actually met.

## Non-goals

Do not hide failures through retries, sleeps, exception swallowing, skipped tests, narrower browser coverage, relaxed accessibility/business assertions or increased global timeouts. Preserve architecture, data and payment invariants, authentication policy and existing coverage thresholds. Do not merge, archive or declare release readiness before verification.

## Impact

Testing infrastructure, browser diagnostics and synchronization, narrowly evidenced storefront navigation changes, Production Docker CI, and the existing testing documentation. Repository protection settings require a separate authorized configuration decision.
