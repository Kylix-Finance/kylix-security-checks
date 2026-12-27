# How does time change a loan balance?

The local borrower owes 30 USDC against 100 USDt. We compare projections at the start, after one hour and after one day from the same starting balance. We use the annual rate reported by the contract within the 3% to 80% range. This tests elapsed time and rounding without independently verifying the rate selection.

We calculate continuous interest with a separate exponential series and a 365.25-day year. We round the debt up to the next millionth of a USDC and the 10% reserve share down. The projected index may differ by up to two index units plus two parts per quintillion. Debt and reserve changes must match exactly. A real loan observed at different finalized times remains outstanding.

## Repeat the local check

From the repository root, use Node 22 and the [SEC-09 prerequisites](../sec-09/README.md).

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm run sec-17
```

Expect the settings check and the local example to pass. The command reads finalized Hub code and runs it locally with invented accounts, tokens, prices and open caps. It sends no live transaction. A matching finalized loan record is still required for SEC-17. No human audited the code. This example is outside HUB-R0001.
