# What if I offer more than I owe?

The example borrows 30 USDC against 100 USDt, pays 10 USDC and offers up to 25 USDC to close the remaining 20. Only 20 should leave the wallet. In a separate DOT example the borrower sends 35 DOT to settle 30 and should get 5 back. Both examples compare net wallet and contract transfers, pool cash and the debt shares removed. No time passes between borrowing and repayment. A live receipt and resulting position are still needed.

## Repeat the local check

From the repository root, use Node 22 and the [SEC-09 prerequisites](../sec-09/README.md).

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm run sec-06
```

Expect the settings check and the local example to pass. The command reads finalized Hub code and runs it locally with invented accounts, tokens, prices and open caps. It sends no live transaction. A matching finalized loan record is still required for SEC-06. No human audited the code. This example is outside HUB-R0001.
