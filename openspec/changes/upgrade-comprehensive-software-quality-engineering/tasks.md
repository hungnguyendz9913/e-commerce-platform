## 1. Baseline and specification

- [x] Inspect architecture, OpenSpec context and archived testing/payment changes.
- [x] Execute fresh unit/component baseline and retain full-source coverage.
- [ ] Execute baseline HTTP, PostgreSQL, browser and performance checks; record environment limitations.
- [x] Validate proposal and spec deltas before implementation.

## 2. Behavioral verification

- [ ] Extend backend business-rule and boundary assertions; strengthen payment gates.
- [ ] Extend component failures, validation, duplicate submissions and recovery.
- [ ] Strengthen payment HTTP schemas, authorization and negative inputs.
- [ ] Extend real PostgreSQL concurrency, security and recovery checks; repeat contention cases.
- [ ] Preserve three engines and add representative mobile and accessibility journeys.

## 3. Extended engineering

- [ ] Add and execute selected mutation testing; investigate survivors.
- [ ] Add reproducible property-based business invariant checks.
- [ ] Add bounded performance workloads/profiles, dataset provisioning and post-write invariants; measure baseline.
- [ ] Add security tooling and isolated scan boundaries; record real findings.
- [ ] Add controlled resilience checks and committed-state recovery assertions.
- [ ] Integrate fast and extended CI with retained artifacts and unconditional cleanup.

## 4. Delivery

- [ ] Execute lint, typecheck and every applicable suite; record before/after evidence.
- [ ] Update reports, traceability, README and testing guide.
- [ ] Verify CI success, archive only after verification, push reviewable commits and open PR without merging.
