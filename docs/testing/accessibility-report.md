# Accessibility verification

`apps/web-e2e/src/accessibility.spec.ts` runs axe-core 4.11 WCAG A/AA tags through WCAG 2.2, attaches the complete result for each page, and fails on every reported violation. Rules are not disabled. Cases cover home, catalog, detail, login, registration, populated cart/checkout, account/profile, COD result, customer order detail and the administrative dashboard. Keyboard checks verify named controls receive focus and a focus ring. Desktop Chromium/Firefox/WebKit and Pixel 7/iPhone 13 configurations preserve the browser matrix.

## Findings addressed

| Executed finding                                                                | Change                                                                                                |
| ------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| Unnamed product-image links when a product has no image                         | Name the link with its product identity                                                               |
| Slate text at 2.56:1 on white, 4.34:1 on gray and 4.31:1 on selected blue       | Darken affected body text, footer/payment labels, order progress, account cards and admin description |
| White text on red out-of-stock badges at 3.48:1                                 | Use the darker red badge background                                                                   |
| 16px password visibility controls                                               | Increase the interactive target to 32px without changing the icon                                     |
| Nested totals wrappers invalidated definition-list semantics                    | Keep each total's dt/dd pair within one direct dl group                                               |
| Long generated product names widened mobile checkout beyond the visual viewport | Constrain grid tracks and add an overflow assertion in the real purchase journey                      |

The root document language is now Vietnamese (`vi`), matching its content. Narrow product-card actions and pagination wrap rather than clip or overflow as the catalog grows.

The component and browser suites retain regression assertions for these paths. Mobile category selection opens its real filter control before choosing a category; no force-click bypass was added. Full final execution counts are in the engineering report and machine-readable evidence.

Automated scans do not establish WCAG conformance. Manual screen-reader, zoom/reflow, complex focus restoration, touch ergonomics and every modal/state combination remain separate work. Local WebKit startup requires host libraries unavailable in this executor; the production CI installs its required system dependencies and runs WebKit and mobile Safari.

Executed final implementation matrix: 264 passed, zero failed/skipped/flaky, including 60 axe page scans and five keyboard executions. Desktop projects each ran 74 cases; mobile Chrome and mobile Safari each ran 21. [Browser evidence](evidence/browser.json).
