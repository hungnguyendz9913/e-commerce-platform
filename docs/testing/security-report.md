# Security verification

## Execution boundaries

Real PostgreSQL tests exercise disabled accounts, revocation, single-use refresh rotation under concurrency, role/ownership denial, registration mass assignment, SQL-like search values and sensitive profile fields. Payment suites verify exact signed bytes against an independent HMAC oracle, malformed/oversized events, timestamp boundaries, replay/deduplication and committed-state rollback. Frontend state uses the authoritative order/payment response rather than a success query parameter.

A passing test is evidence for its named path, not proof that all injection, CSRF or authorization attacks are impossible. `npm audit --omit=dev`, redacted Gitleaks history scanning and CodeQL security-extended run in the security workflow. Dynamic ZAP is passive and restricted to the disposable loopback storefront. No production or third-party service is scanned.

## Dependency findings

The fresh npm production graph audit reports **29 affected dependency entries: 3 critical, 19 high and 7 moderate**. Advisory entries may describe transitive/build tooling and overlapping causes; they are not 29 independently confirmed remotely exploitable defects. A separate fresh audit of the unchanged `c6ec74b` main lockfile produced the same counts and high/critical advisory identities; none of those pairs were introduced by the upgrade. Exact advisory identities, severity and affected ranges are retained in `security-baseline.json`; the raw current audit is an artifact.

High-priority entries include Next.js, proxy-addr and cross-spawn at critical severity, and Axios, Multer/body-parser, Prisma/config tooling, PostCSS, image-processing dependencies and other transitive packages at high severity. Updating these packages requires a separately validated dependency remediation change; this testing upgrade does not mark them fixed. Avoid an indiscriminate forced major-version audit fix.

`node tools/quality/dependency-audit.mjs` fails on a new high/critical package-advisory pair or severity escalation, and on scanner/network/invalid-report errors. The historical baseline is explicit and is never refreshed automatically in CI. An unchanged advisory count is not an adequate gate; matching identities are checked. Existing accepted debt remains visible in every report.

## Secret and static analysis results

Gitleaks 8.24.3 scanned 172 local commits (about 4.06 MB) with redaction and found no leaks. The corresponding CI scan has also passed. CodeQL security-extended completed successfully in CI. This statement describes execution; it does not independently certify every dependency or infer that a successful upload proves zero exploitable defects. Final workflow references are in the engineering report.

## HTTP and abuse controls (inspection)

Production session cookies use HttpOnly, Secure and SameSite=Lax. Payment mutation proxies reject cross-site requests and require JSON. Nest DTO validation rejects unknown fields. Resource ownership is tested at real database boundaries; controller contracts separately test role denial. Password reset responses avoid account enumeration and invalidate old sessions.

No application rate-limiting policy was found in the inspected Nest bootstrap/modules. Authentication abuse limits and broader cookie-mutating endpoint CSRF coverage remain important follow-up work. These are gaps, not false positives or claims of a demonstrated exploit. Automated scanning cannot establish complete application security.

## Passive dynamic scan

The extended job retains ZAP HTML/JSON reports. It runs the image's own user so ZAP can write its internal automation plan, while only the disposable report directory is writable on the host. Dynamic findings, any narrowly justified exceptions, and final enforcement status are recorded in the final engineering evidence. Tool setup errors are never counted as a completed scan.

The completed initial scan at `d943550` used ZAP 2.16.1 and failed with warnings, including an outdated-scanner warning. Confirmed missing anti-clickjacking, nosniff and permissions headers plus framework disclosure were addressed in Next configuration. Browser assertions verify the actual response headers and escaped reflected search input. The root document language now matches Vietnamese content.

The reviewed policy in `zap-baseline.json` preserves the confirmed **missing CSP as existing debt** and limits the anti-CSRF review to the exact `/forgot-password` path. Completing reset still requires the emailed one-use token; no equivalent exception applies to authenticated account changes. `zap-gate.mjs` requires ZAP 2.17.1, a nonempty loopback-site report and valid finding records. It fails on new medium/high findings, risk escalation, foreign targets and outdated-scanner alerts. Four executed Node tests verify those enforcement boundaries. All low/informational and reviewed findings remain in the JSON review report, with `cleanScan: false` whenever findings exist. A reviewed gate pass does not mean an empty or vulnerability-free scan.

Remaining initial low/informational findings included framework-chunk numeric constants flagged as Unix timestamps, comments containing `query`, redirect content type/cache information, potential user-controllable filter attributes and site-isolation hardening. A targeted reflected-input browser test addresses the search path; it is not a general XSS proof. The final scanner revision, retained findings and policy outcome are recorded in the engineering evidence after the rerun.

## Final executed passive scan

[Extended run 46797518056](https://github.com/hungnguyendz9913/e-commerce-platform/actions/runs/46797518056) at `9fb5176` completed ZAP 2.17.1 and passed the explicit review gate. [Retained review evidence](evidence/passive-security.json) contains 28 finding instances: four confirmed CSP-debt instances, two endpoint-reviewed reset-form instances and 22 low/informational instances. There are seven distinct plugin IDs (10019, 10031, 10038, 10049, 10096, 10202 and 90004); counts of alert types and URL instances are different measures. No unreviewed medium/high finding or outdated-tool warning passed the gate. The report explicitly has `cleanScan: false`.

Missing anti-clickjacking/nosniff/permissions headers and framework-disclosure alerts from the initial scan no longer appear. Remaining site-isolation warnings concern additional hardening beyond COOP; COEP/CORP compatibility needs review before enforcing it. Raw HTML/JSON, all low/informational findings and scanner logs remain in the CI artifact. No authenticated active penetration test or exploit certification is claimed.

An executed synthetic regression probe verified that an unreviewed medium finding exits with status 1 through the same `tee` pipeline. The workflow now explicitly selects bash with pipefail; this probe is a gate test, not an application scan finding.

## Full development and production graph

A separate completed `npm audit --json` comparison reports **98 affected entries on unchanged main → 101 on this branch**. Main: eight critical, 46 high, 43 moderate, one low. Feature: eight critical, 46 high, 46 moderate, one low. No new direct high/critical package-advisory identity appeared in the full graph either. [Exact comparison](evidence/dependency-comparison.json).

The added affected entries are `@stryker-mutator/core` and `@stryker-mutator/jest-runner` through existing minimatch advisories, plus `typed-rest-client` through qs. A new moderate qs advisory identity (1119502) appears in that dependency path. These are newly introduced tooling risks and remain open; they are not reported as resolved or hidden in the production-only gate. npm's proposed Stryker fixes are major downgrades, which would require separate compatibility verification. Remediate the tooling graph alongside the existing production debt; do not infer safety from the absence of new high/critical findings.
