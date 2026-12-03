# CI determinism and authenticated navigation evidence

[PR #8](https://github.com/hungnguyendz9913/e-commerce-platform/pull/8) tracks the active OpenSpec change `stabilize-ci-determinism-and-browser-reliability`.

## Incident and reproduction

The PR #7 head and the resulting main commit `c49ffc0188195ab8ea16614b826ff7a8caa8b118` share tree `93a5a5a9a616f4dd4474ebe780c53933510ee995`. That main commit passed [run 46828613116](https://github.com/hungnguyendz9913/e-commerce-platform/actions/runs/46828613116) and failed [run 46840746449](https://github.com/hungnguyendz9913/e-commerce-platform/actions/runs/46840746449) with 267/269 browser cases. The failure artifact is [15583648366](https://github.com/hungnguyendz9913/e-commerce-platform/actions/runs/46840746449/artifacts/15583648366), SHA-256 `e51fccde158c4c48fac58379d50b9dcd69e4ec671110f34d297207c085ffa384`. It contains the reports, traces, screenshots and videos for both cases.

Relative times in milliseconds from each trace's monotonic clock:

| Profile and destination | Cart POST 201 | Cart GET 200 | Product RSC starts | Destination starts | Next.js reports RSC failure | Product document starts |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| WebKit, cart | 102937 | 102983 | 103006 | 103032 | 103033 | 103038 |
| Mobile Safari, profile | 203601 | 203623 | 203645 | 203657 | 203658 | 203660 |

Both destination document requests were interrupted. In both traces the fresh product document returned 200. The product RSC request was already in flight when the destination started, and Next.js logged that it fell back to browser navigation. WebKit recorded no response status for the product RSC request. Mobile Safari recorded 200 response headers before the browser reported a load failure. The product page and successful cart API calls occurred after the login transition. These observations locate the failure after the committed cart mutation.

On draft tree `70a8d1b85202acf326045020068d109a133deb37`, 12 ordinary executions passed on a fresh native production build behind HTTPS. In the same session, the controlled test held the Next.js product refresh until navigation to cart or profile began, then aborted the refresh. All four combinations failed with the same interrupted-navigation error (both destinations in both browser profiles). The test used the real login and cart UI, real API/database writes and a single document navigation to the requested destination. The runtime was Playwright 1.64.1, native Linux WebKit 27.2 build 2370, libsoup 3.6.6, Next.js 16.1.7, Node 24.22.3, Caddy 2.10.2 and PostgreSQL 18.7. This local run used Debian 13 and process isolation. Hosted acceptance uses the official Ubuntu Noble browser image and Docker Compose stack.

The add-to-cart entry point keeps the confirmed cart read and success message. The cart and checkout views fetch cart state when mounted, the header has no cart count, and stock is committed through checkout. The product page refresh was redundant. The component regression failed with one refresh before the fix and passed with the same POST and follow-up GET after the fix (19 commerce cases passed).

The first local controlled run after removing the refresh passed three cases. The fourth failed in fixture setup at registration with HTTP 409. This disposable stack had skipped the production smoke before running browser tests. The production smoke creates the initial customer role. The repository creates that role via an empty-update Prisma upsert within the registration transaction, so simultaneous first registrations can compete on the role's unique name. This is consistent with the local failure. CI runs the HTTP and SMTP smoke before browser verification. The local follow-up uses that same ordering.

The draft's [run 47130667519](https://github.com/hungnguyendz9913/e-commerce-platform/actions/runs/47130667519) passed hosted lint, typecheck, Jest coverage, contracts and PostgreSQL integration. The browser matrix passed 268 of 269 cases. Mobile Safari reported 2.37:1 login submit contrast during hydration. The form now uses a darker disabled background while retaining the hydration guard. The server-rendered login regression failed before that correction. The independent gate repeats the public login axe case as well as the existing cases.

## Input and gate policy

| Input or gate | Policy |
| --- | --- |
| Checkout | Record the actual checked-out commit and tree. A pull request uses GitHub's test merge, a merge-group run uses the queued merge candidate, and a main push or manual run uses its selected ref. |
| Runner and builds | Use Ubuntu 24.04, exact Node 22.23.5 and `npm ci` with the committed lockfile. Pin Actions by commit, the Dockerfile frontend and base images by digest, and the production Compose services by digest. Record Docker/Compose versions, built image IDs, and installed OpenSSL and CA package versions. Hosted runner images and the Debian security package mirror still receive updates and are identified in artifacts. |
| Browser | Pin the matching Playwright image by digest, verify Playwright 1.64.1 and the bundled WebKit networking library, and retain separate full-matrix, five-project repetition and incident reports. Browser tests run with two workers, a 45-second per-test budget and zero retries. |
| Essential production, security and extended quality | Run on pull requests, main pushes, merge groups and manual dispatch. The bounded extended profile includes mutation, eight commerce smoke workloads and database invariants, restart recovery, and passive ZAP. |
| Long capacity profiles | Load, stress, spike and soak are explicit manual choices on a disposable stack. Prior unexpected-error failures and capacity limits remain recorded. [Capacity evidence](performance-report.md) |
| Known security debt | Preserve the existing dependency and passive scan policies, including reviewed CSP debt. [Security evidence](security-report.md) |
| Branch protection | PR #8 is open against main. The branch protection endpoint requires authenticated access, and the available repository connector does not expose the ruleset or required-check configuration. A merge-queue event remains unverified pending an enabled queue. |

## Verification ledger

Strict OpenSpec validation passed with OpenSpec 2.3.0. Local tooling attempts included a failed unauthenticated Git push probe, an Nx plugin worker startup failure, and a WebKit native library check failure. The local production build completed with Nx's in-process plugin mode and WebKit launched after making the installed GTK and Graphene libraries available. The first attempts to start native services also exposed the executor's Unix-socket and privileged-port restrictions. The later disposable run used TCP-only PostgreSQL and unprivileged HTTPS. These are local setup results.

Candidate verification runs and outputs will be recorded here as they complete.
