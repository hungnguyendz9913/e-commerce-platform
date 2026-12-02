# Selected mutation campaign

Executed Stryker 10.1.1 with Jest/SWC against eight production files and the explicit ranges in `stryker.config.mjs`. This is selected critical-code sensitivity, not a repository-wide mutation score. [Retained evidence](evidence/mutation.json) includes every surviving/uncovered mutation, location and replacement. CI also retains complete HTML/JSON reports.

| Result                                            |  Count |
| ------------------------------------------------- | -----: |
| Killed                                            |    414 |
| Survived                                          |     67 |
| No coverage                                       |      4 |
| Timeout / compile error / runtime error           |      0 |
| Total valid mutants                               |    485 |
| Score, including uncovered mutants in denominator | 85.36% |
| Enforced minimum                                  |    80% |

The first four-file campaign measured 75.99%. An independent HMAC oracle exposed a missing assertion about the exact timestamp separator and original signed bytes; strengthening it raised that narrower campaign to 85.20%. Expanding to order, inventory, voucher and auth decisions initially measured 78.14%. Added assertions cover payment eligibility on paid/canceled orders, exact voucher limits, persisted provider-outcome prerequisites and order attempts. The final **eight-file** campaign is 85.36%; narrower and expanded scores must not be compared as identical scope. No mutant exclusions or reduced break threshold were used to obtain the final result.

| Selected module                    | Killed | Survived | Uncovered |
| ---------------------------------- | -----: | -------: | --------: |
| Order eligibility and attempts     |     38 |        4 |         1 |
| Signed mock provider               |    188 |       36 |         1 |
| Voucher eligibility and discounts  |     78 |        8 |         2 |
| Auth password reset decision range |     18 |        7 |         0 |
| Checkout cart validation           |     34 |        8 |         0 |
| Checkout totals                    |     17 |        0 |         0 |
| Inventory reserve decision range   |     21 |        4 |         0 |
| Payment state decisions            |     20 |        0 |         0 |

## Survivor review and limits

Remaining string/object-literal mutations include error response details that are not asserted byte-for-byte. Several regex mutations concern signing-secret syntax and malformed input; surviving regex mutants are **not** assumed equivalent or harmless. Inventory's nonpositive-quantity branch, voucher redemption error handling and a missing order-attempt error path need further independent boundary assertions. The four uncovered mutations are retained as coverage gaps. Review the full retained list before expanding scope; do not automatically label survivors equivalent.

The source selected for this campaign is unchanged by the subsequent header/layout/documentation commits. Jest runner dry-run coverage and deterministic properties are part of the campaign. Property-generated samples are not reported as additional individual tests.

Reproduce with `npm ci`, `npm run db:generate`, then `npm run test:mutation`. The command builds the five shared libraries it needs. It enforces 80% and uses two workers, a 10-second mutant timeout and per-test coverage analysis. It does not require merchant credentials or a live database.
