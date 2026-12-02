## Context

Starting commit c6ec74b includes archived testing and payment changes, PostgreSQL target/identity protection, synchronized contention cases and production Compose verification on three engines. Node 24.22.3 is available locally; CI uses Node 22. Nx workers require NX_ISOLATE_PLUGINS=false in this host. Docker and PostgreSQL are initially absent.

## Goals / Non-Goals

Preserve functional behavior and existing gates, measure improvement, extend high-risk boundaries and provide reproducible commands. Do not inflate counts, exempt uncovered application source, weaken security or scan external deployments.

## Decisions

1. Keep existing layers. Stubs test HTTP/controller contracts; PostgreSQL tests assert committed effects. Coverage remains full-source Jest evidence and never includes browser counts.
2. Use fast-check with fixed default seeds and configurable replay path. Exercise production pricing, voucher and inventory decisions rather than reimplement them inside tests.
3. Use Stryker's Jest runner with explicit SWC Jest configuration and selected production business modules. Record all mutant categories and enforce a measured threshold only for selected code. Keep extended work outside each PR.
4. Add axe scans to isolated browser journeys and mobile projects; no disabled rules to hide violations. Automated scans cannot prove WCAG conformance.
5. Use bounded k6 profiles, test-only datasets, operation/error metrics and post-write database invariants. Require loopback disposable deployment opt-in for writes, scans and faults. Preserve database identity checks.
6. Security checks use dependency auditing, secret scanning, static analysis and isolated ZAP; genuine findings and tool failures remain visible. No blanket baseline suppressions.
7. Retain existing production/browser CI. Extended jobs use manual/scheduled triggers, explicit timeouts, artifacts and unconditional cleanup.

## Risks / Trade-offs

Broad coverage targets are aspirations until measured; do not claim 85/80 or 75/70 without evidence. Mutation cost is bounded by selected source. Container, browser and network limitations may block verification; keep incomplete tasks unchecked and do not archive until applicable verification succeeds. Historical documentation is not a fresh baseline.

## Measured serialization contention
A 10-user mixed load produced checkout HTTP 500 responses. Bounded request diagnostics identify the checkout operation; API logs show Prisma P2034 from payment creation after the existing serializable retry budget. PostgreSQL records repeated SSI aborts. Keep isolation, constraints and the existing three retries. Introduce bounded jitter between serialization retries, verify delay and exhaustion with fake clocks, and compare the same dataset/profile before and after. Business rejection metrics must never include unexpected 5xx responses.

## Passive security finding triage
The executed ZAP scan found missing clickjacking/nosniff/permissions headers and framework version disclosure. Add narrow response-header hardening and reflected-input browser assertions. Keep the existing global CSP gap explicit as measured security debt; nonce-based CSP would change rendering/cache policy and needs its own design. The anti-CSRF warning is limited to the unauthenticated cookie-independent forgot-password form; abuse limiting remains a separate gap. Enforce no unreviewed medium/high alerts, no risk escalation and no scanner setup/outdated-tool failure. Retain all low/informational findings and full raw reports. The versioned review policy is never auto-refreshed.
