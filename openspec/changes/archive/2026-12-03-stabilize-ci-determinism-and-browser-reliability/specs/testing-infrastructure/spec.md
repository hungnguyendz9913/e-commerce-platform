## ADDED Requirements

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
