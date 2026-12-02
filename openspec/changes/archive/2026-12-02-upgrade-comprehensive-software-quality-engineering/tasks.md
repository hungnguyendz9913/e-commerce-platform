## 1. Baseline and specification

- [x] Inspect architecture, OpenSpec context and archived testing/payment changes.
- [x] Execute fresh unit/component baseline and retain full-source coverage.
- [x] Execute baseline HTTP/PostgreSQL checks, inventory browser/performance boundaries and record the unavailable main-only browser/CI baseline explicitly.
- [x] Validate proposal and spec deltas before implementation.

## 2. Behavioral verification

- [x] Extend backend business-rule and boundary assertions; strengthen payment gates.
- [x] Extend component failures, validation, duplicate submissions and recovery.
- [x] Strengthen payment HTTP schemas, authorization and negative inputs.
- [x] Extend real PostgreSQL concurrency, security and recovery checks; repeat contention cases.
- [x] Preserve three engines and add representative mobile and accessibility journeys.

## 3. Extended engineering

- [x] Add and execute selected mutation testing; investigate survivors.
- [x] Add reproducible property-based business invariant checks.
- [x] Add bounded performance workloads/profiles, dataset provisioning and post-write invariants; measure baseline.
- [x] Add security tooling and isolated scan boundaries; record real findings.
- [x] Add controlled resilience checks and committed-state recovery assertions.
- [x] Integrate fast and extended CI with retained artifacts and unconditional cleanup.

## 4. Delivery

- [x] Execute lint, typecheck and every applicable suite; record before/after evidence.
- [x] Update reports, traceability, README and testing guide.
- [x] Verify CI success, archive only after verification, push reviewable commits and open PR without merging.

## Verification boundaries and measured failures

The successful implementation CI, 125 repeated PostgreSQL cases, complete 30-minute soak, actual security findings and coverage exceptions are retained in docs/testing/engineering-report.md and docs/testing/evidence/. Load/stress/spike/soak strict zero-error gates failed while committed invariants held; these are measured capacity findings, not bypassed passes. Broad coverage targets, missing CSP and dependency debt remain explicit. The full graph adds three moderate tooling entries and no high/critical advisory identity. Existing cart-api-e2e-tests strict validation fails on its pre-existing placeholder Purpose. The new quality capability and change validate independently.
