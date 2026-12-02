# Full-source coverage report

Fresh baseline is main `c6ec74b`; current code is `0fdf69b`. These are executed Jest measurements. Unexecuted application files remain included. The raw LCOV, HTML and JSON summaries are CI artifacts; [baseline](baseline.json) and [current domain evidence](evidence/coverage.json) retain comparable totals.

| Target / metric | Baseline % | Current % | Change (percentage points) |
| --------------- | ---------: | --------: | -------------------------: |
| api statements  |      74.80 |     80.27 |                      +5.47 |
| api branches    |      55.35 |     61.41 |                      +6.06 |
| api functions   |      62.62 |     67.24 |                      +4.62 |
| api lines       |      74.98 |     80.25 |                      +5.27 |
| web statements  |      38.88 |     46.33 |                      +7.45 |
| web branches    |      39.19 |     47.35 |                      +8.16 |
| web functions   |      35.65 |     42.45 |                      +6.80 |
| web lines       |      39.87 |     47.42 |                      +7.55 |

## Business-domain comparison

Columns are statements / branches / functions / lines, in percent. Domain values aggregate covered and total counts; they do not average file percentages.

| API domain | Baseline                      | Current                       |
| ---------- | ----------------------------- | ----------------------------- |
| auth       | 86.29 / 76.00 / 75.38 / 86.10 | 86.29 / 76.00 / 75.38 / 86.10 |
| users      | 48.08 / 28.57 / 20.51 / 48.54 | 73.08 / 63.27 / 35.90 / 72.82 |
| addresses  | 66.15 / 37.84 / 42.86 / 66.15 | 66.15 / 37.84 / 42.86 / 66.15 |
| products   | 89.87 / 64.67 / 92.86 / 89.70 | 89.87 / 64.67 / 92.86 / 89.70 |
| categories | 33.80 / 10.20 / 14.89 / 34.06 | 78.87 / 75.51 / 53.19 / 79.71 |
| carts      | 59.06 / 40.62 / 40.74 / 59.06 | 59.06 / 40.62 / 40.74 / 59.06 |
| checkout   | 90.41 / 58.75 / 79.41 / 90.14 | 91.78 / 61.25 / 79.41 / 91.55 |
| inventory  | 94.52 / 74.00 / 94.12 / 94.52 | 94.52 / 74.00 / 94.12 / 94.52 |
| vouchers   | 60.36 / 43.10 / 48.08 / 59.51 | 60.95 / 43.97 / 48.08 / 60.12 |
| orders     | 72.77 / 45.56 / 65.31 / 72.25 | 74.65 / 49.70 / 65.31 / 74.16 |
| payments   | 85.91 / 68.09 / 88.89 / 88.81 | 90.27 / 74.04 / 88.89 / 91.70 |
| dashboard  | 75.00 / 17.39 / 50.00 / 74.67 | 75.00 / 17.39 / 50.00 / 74.67 |

## Enforced gates and exceptions

API remainder floors are 76 / 55 / 60 / 76. Jest subtracts separately gated paths before applying its global remainder threshold; full-source totals above still include all source. Payment directory floors are 88 / 74 / 88 / 91, payment service 98 / 85 / 100 / 100 and signed mock provider 100 / 95 / 100 / 100. Auth, checkout, inventory, orders and vouchers have additional measured floors in `apps/api/jest.config.cts`. Web floors increased to 45 / 45 / 41 / 46. No existing floor was lowered.

The proposed backend 85/80/85/85 and frontend 75/70/75/75 targets have **not** been achieved. Broad backend repositories, DTO/decorator branches and frontend server routes remain insufficiently executed by Jest. Auth also remains below the aspirational 90% lines/85% branches across its entire directory. Browser and database execution are valuable separate evidence and are not merged into these percentages. Raising floors beyond observed coverage or writing assertions only to exercise framework declarations would misrepresent quality. Prioritize user-visible auth/admin/server error branches and repository query boundaries next.

Reproduce with `npm ci`, `npm run db:generate`, then `npm run test:coverage`; CI uses Node 22. Local Node 24 requires the Nx environment flags above. Counts and durations are retained in the evidence file; runtime changes are not a benchmark of test efficiency on a shared host.
