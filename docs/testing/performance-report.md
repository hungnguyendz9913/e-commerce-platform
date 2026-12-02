# Performance and capacity evidence

These are **executed native API benchmarks**, not estimated production capacity. Raw k6 metric summaries without fixture credentials are retained in [performance evidence](evidence/performance.json). The GitHub extended job separately runs all eight smoke workloads against production containers and retains resource samples, logs and post-write invariant reports.

## Environment and workload

Native runs use Node 24.22.3, PostgreSQL 17.12 and k6 1.4.2 on a shared Linux x64 executor exposing nine AMD EPYC 9V74 CPU entries and 10451402752 bytes memory. These are host observations, not dedicated container CPU/memory allocations. Workloads call the direct loopback Nest API; they do not measure browser rendering or a public network. Diagnostics retain host hardware metadata, load average/free memory and PostgreSQL active connections/waits. Native per-process CPU percentage/RSS was not collected. Container CPU/memory samples come from the separate CI Docker run.

All datasets contain 100 products including a one-unit flash-sale product. Smoke uses 20 fixture customers and 1000 stock per ordinary product. Load/stress/spike comparisons use 40 customers and 100000 stock per ordinary product. Each long profile starts with its own fresh disposable database. The soak campaign uses five active customers and 100000 stock per ordinary product. Price is 42000 whole VND; fixture credentials are test-only and omitted from committed evidence.

Eight workloads exercise browse, search/filter, auth, cart mutation, checkout, last-unit flash sale, simulated payment and mixed operations. Mixed rotates browse, search, cart, checkout and payment operations and requires positive checkout and payment counts; auth and flash-sale also have dedicated workloads. Refresh tokens rotate before access-token expiry during long runs. Expected business 409/422 responses are measured separately; unexpected 5xx, transport failures and failed prerequisites cannot be counted as successful business refusals.

Profiles are bounded: smoke 10 seconds/up to two users; load 30-second ramp plus two minutes at ten; stress four one-minute ramps through 5/10/20/40; spike 10 seconds at one, one-second jump to forty, thirty-second hold and ten-second recovery; soak thirty-second ramp plus thirty minutes sustained. Counts clamp to available fixture users. Post-write validation runs even after a failing k6 exit and then propagates the benchmark failure.

## Measured mixed-workload results

| Profile / retry spacing              | Requests | Business ops/s | Unexpected failures | HTTP p95 ms | HTTP p99 ms | Strict zero-error gate |
| ------------------------------------ | -------: | -------------: | ------------------: | ----------: | ----------: | ---------------------- |
| Load, immediate retries              |    40731 |          93.06 |      1666 (4.0903%) |      101.56 |      166.56 | Failed                 |
| Load, 25 ms base backoff             |    39785 |          88.28 |       830 (2.0862%) |      141.49 |      327.30 | Failed                 |
| Load, 100 ms base backoff            |    47636 |         105.66 |       143 (0.3002%) |       57.38 |      444.92 | Failed                 |
| Stress, 100 ms base backoff          |    69327 |          95.95 |      1126 (1.6242%) |      173.78 |      957.96 | Failed                 |
| Spike, 100 ms base backoff           |    13102 |          85.49 |        50 (0.3816%) |      236.41 |      598.97 | Failed                 |
| Soak, five VUs / 100 ms base backoff |   616673 |         112.38 |       560 (0.0908%) |       22.89 |      206.12 | Failed                 |

Every completed profile above passed committed inventory conservation, nonnegative stock, valid order arithmetic and absence of duplicate successful charge records. Strict k6 zero-error gates still failed and were **not lowered**. Low latency alone cannot establish reliability.

The immediate-retry API/PG logs identify Prisma P2034 serialization conflicts during checkout/payment creation after the existing retry budget. Bounded randomized spacing keeps Serializable isolation and three retries; fake-clock tests cover spacing and exhaustion. Observed ten-user unexpected failures fell from 4.09% to 0.30%, while p99 latency increased. Shared-host scheduling and other activity limit causal attribution and repeatability. This is evidence of a contention problem and partial mitigation, not a claim that all failures are solved or that production throughput improved by a guaranteed percentage.

## Smoke and soak status

All eight completed local smoke workloads had zero unexpected failures and passed their post-write invariants. The retained mixed smoke recorded 892 requests, 298 business operations and HTTP p95 13.77 ms. Smoke is an instrumentation/regression check, not a capacity certificate.

The interrupted first soak run is not a result. Workspace maintenance removed its running environment before completion. The complete fresh rerun held five VUs for 30 minutes after a 30-second ramp and finished in 1830.19 seconds: 616673 requests, 205675 successful business operations (112.38/s), 560 unexpected failures (0.0908%), HTTP p95 22.89 ms and p99 206.12 ms. It returned exit 99 because checks/zero-error thresholds failed. All 100 product conservation checks, order arithmetic and duplicate-charge invariants passed. [Complete soak evidence](evidence/soak.json).

## Reproduction and operating limits

Use a fresh disposable production Compose stack with `deploy/compose.quality.yml`, the `shopvn_test` identity, loopback targets and `SHOPVN_PERF_DISPOSABLE=true`. Run `npm run perf:prepare`; set `SHOPVN_PERF_PROFILE`, `SHOPVN_PERF_WORKLOAD`, `SHOPVN_PERF_DATA`; execute `k6 run --summary-export=<path> deploy/k6/commerce.js`; always run `npm run perf:verify` even if k6 fails. The extended workflow automates this sequence, diagnostics, artifacts and teardown. Choose the workflow's manual bounded profile for repeat campaigns.

A maximum sustainable throughput has **not** been established. Five-user soak, ten-user load and forty-user stress/spike observations bound only these shared-host scenarios. Before a production capacity commitment, rerun on dedicated resources with fixed container allocations, per-operation latency/error budgets, repeated trials, database query/SSI diagnostics and a separately designed contention fix. Do not raise retry count, relax isolation or change business rejection classification just to make the benchmark green.

For the measured long native dataset settings, export `SHOPVN_PERF_USERS=40 SHOPVN_PERF_STOCK=100000 SHOPVN_PERF_PRODUCTS=100` **before preparing a fresh dataset**. The load profile still has ten active VUs; stress/spike can use forty. For the reported native soak choose five fixture users. Do not prepare over an existing dataset or reuse a failed profile's reservations as the next profile's baseline.

## Observed container resources in CI smoke

These are sampled peaks from the separate Docker smoke campaign at `9fb5176`; they do not describe the native long-profile runner or dedicated allocations. CPU percentage follows Docker per-core accounting. [Evidence](evidence/container-resources.json) records valid sample counts.

| Service  | Peak sampled CPU % | Peak sampled memory MiB |
| -------- | -----------------: | ----------------------: |
| web      |              20.04 |                  128.90 |
| api      |              97.87 |                  489.50 |
| postgres |              46.06 |                   47.39 |
| mailpit  |               3.11 |                    7.44 |

The completed soak retained 81934 committed orders and five sessions. Its latest committed order was 1800.088 seconds after the last initial session creation; this supports continued authenticated writes beyond the 15-minute access-token lifetime, without repeated login. This is an inference from the session/order records and exercised refresh code, not a separately counted refresh metric. Native timestamp-without-time-zone values are driver-formatted; the report uses their relative span rather than asserting canonical UTC event times. Native diagnostics retained 1828 samples; sampled database backends peaked at 8. Native per-process CPU/RSS and a production capacity ceiling remain unmeasured.
