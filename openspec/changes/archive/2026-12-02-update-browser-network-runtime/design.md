# Browser runtime correction

The previous repair is archived with its successfully executed implementation evidence. A subsequent documentation-only head exposed a separate runtime failure, so this change records the dependency correction independently.

The WebKit trace has a completed authenticated home document, simultaneous failed speculative requests and a failed product document request. It is consistent with a networking-process failure, not proof of one specific native stack. The installed WebKit 2287 Linux bundle reports libsoup/3.6.5. Upstream [Playwright issue 42803](https://github.com/microsoft/playwright/issues/42803) identifies a use-after-free fixed in libsoup 3.6.6 and included in Playwright 1.64. Pin 1.64.1, which also contains the 1.64 patch fixes, rather than overriding native libraries or retrying navigation.

Only the Playwright dependency family should change in the lockfile. Nx continues using its existing Playwright integration. CI selects its official image from the installed package version, so no independent image version can drift. Review release compatibility, list all configured cases, typecheck, run the HTTP contracts and verify the full 269 browser cases plus 75 required repetitions in the official container. Native WebKit execution may be unavailable when system multimedia libraries are missing; do not count launch failures as executed application evidence.

## Catalog filter navigation

The updated runtime run 46816179361 verified libsoup 3.6.6 and passed 269 full cases, but its repetitions passed 74/75. The failed WebKit category click resolved the correct search-and-category href, completed a normal pointer click, then made no navigation or request. The document remained on search-only results. No native network failure or HTTP rejection appears in this trace. This is a distinct client-navigation failure; do not attribute it to the corrected native library.

Catalog filters are already server-rendered GET URLs. Use ordinary anchors for category/price/stock filters and active-filter removal/reset so they perform document navigation without client-router interception or speculative prefetch. Keep the exact href construction, query preservation, accessible names and business assertions. The deliberate tradeoff is a full page load for filter changes. Other navigation remains unchanged. Existing catalog component checks and the repeated real browser customer workflow verify the resulting behavior; do not replace the click with a test-side goto or retry it.
