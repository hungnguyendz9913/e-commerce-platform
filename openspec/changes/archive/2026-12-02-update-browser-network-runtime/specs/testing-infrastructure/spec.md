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

### Requirement: Server-rendered catalog filter navigation

Catalog filter links SHALL navigate through their rendered GET URLs and preserve the active search query when selecting or clearing a filter.

#### Scenario: A customer selects a category after searching

- **WHEN** the customer clicks a rendered category filter on a search-results page
- **THEN** the browser loads the category-and-search URL and its matching product results
- **AND** verification retains the actual pointer click and existing order, cancellation and stock assertions without a test-side navigation fallback
