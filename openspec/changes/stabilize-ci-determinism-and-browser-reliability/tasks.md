## 1. Diagnosis

- [x] Confirm identical PR/main tree and contradictory same-commit CI outcomes; identify both failing tests from job logs.
- [x] Validate the proposal, design, and testing-infrastructure delta using `openspec validate stabilize-ci-determinism-and-browser-reliability --strict`.
- [x] Inspect retained trace/video/navigation-state artifacts and classify competing navigation; reproduce on disposable production stack.
- [x] Record baseline repetitions and controlled timing experiment; distinguish application bug, test setup and runner/runtime issues.

## 2. Implementation

- [x] Add a failing regression reproducing the demonstrated navigation ordering; preserve real UI interactions and persisted assertions.
- [x] Correct the smallest evidenced application or fixture synchronization defect and verify affected routes, cart behavior, login and accessibility.
- [x] Expand required repetition gate to all authenticated accessibility cases; preserve existing focused tests and separate evidence.
- [x] Add manual and merge-group production verification entry points and audit runtime pinning; verify merge-group compatibility before enabling queue.
- [x] Audit essential PR/main quality parity and protection configuration; document deliberate extended-quality exceptions.

## 3. Verification

- [ ] Run focused repetitions (at least 30 per failed case on each of WebKit and Mobile Safari) with zero unexpected results.
- [ ] Run full production matrix and expanded independent repetition gate twice on the same final candidate tree; retain all actual results.
- [ ] Run existing quality, PostgreSQL, HTTP, deployment, security and applicable extended quality checks without relaxing requirements.
- [ ] Publish evidence with commit/tree, runtime versions/digests, counts, logs, limitations and outstanding debt.
- [ ] Validate strictly, review the completed change, and archive only after verified acceptance; never merge automatically.
