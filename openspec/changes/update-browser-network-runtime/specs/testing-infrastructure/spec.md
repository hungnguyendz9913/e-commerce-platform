## ADDED Requirements

### Requirement: Matched browser verification runtime

The browser checks SHALL use a pinned Playwright release containing the Linux WebKit networking correction and an official container matching that installed release.

#### Scenario: The browser verification dependency changes

- **WHEN** the test runtime is updated to correct an upstream browser networking defect
- **THEN** the lockfile and official container use the same Playwright release
- **AND** all existing browser projects, business assertions, accessibility rules, worker counts, time budgets and zero automatic retries are preserved

#### Scenario: A runtime correction is verified

- **WHEN** the corrected runtime completes production verification
- **THEN** the complete browser matrix and the separate required repetition stage must both pass
- **AND** previously observed failures remain documented alongside the new executed results
