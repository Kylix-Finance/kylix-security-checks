# Did the USDC that moved match the records?

**Yes, for these two transactions.** One wallet deposited 0.1 USDC and later withdrew 0.1 USDC on Polkadot Hub. For each transaction the change in the wallet matched the opposite change in the lending contract. The pool's cash record changed by the same amount as the contract balance.

| Transaction | Hub block | Wallet | Contract | Pool cash |
| --- | ---: | ---: | ---: | ---: |
| [Deposit](https://blockscout.polkadot.io/tx/0x1a7ab3225860a79ddc0305ca6fb4ff5b4065d1117938c58cabd539a3b559a08b) | 24,730,225 | −0.1 | +0.1 | +0.1 |
| [Withdrawal](https://blockscout.polkadot.io/tx/0xa424f21d45e72ed326d2c6b80d5acb606bebe58c4b347d6e730162c767b83867) | 24,730,299 | +0.1 | −0.1 | −0.1 |

All three columns show changes in USDC. The contract can hold tokens outside the pool's cash balance.

Kylix tracks a depositor's claim in shares. The check calculates how many shares the deposit should add and the withdrawal should remove using the conversion rate before each transaction. The wallet and pool each gained 10²³ share units on deposit and lost the same number on withdrawal.

## Repeat the check

Run this from the repository root with Node 22.22.3. No wallet, key or package installation is needed.

```sh
npm run sec-21
```

Expect changes of 100000 and −100000 in the smallest units of USDC, then a line beginning with `PASSED`. The command reads one public endpoint by default. Set `HUB_SECOND_RPC` to a different provider's HTTPS Hub Ethereum RPC URL to compare two sets of answers. Historical state is required. Both endpoints could share infrastructure.

The check reads the transaction, receipt, transfer event and balances at the end of the preceding and transaction blocks. It checks the lending proxy and implementation against HUB-R0001 at each transaction block and at a recent finalized block. A different balance change or a single extra share fails the check. Five altered copies must fail for the expected reasons.

## Limits

This is partial evidence for SEC-21, outside the signed report. Both snapshots for each action showed zero debt. We have not checked other assets, withdrawals constrained by collateral, other transactions within these blocks outside the Ethereum transaction list, or every contract setting. We rely on the RPC answers. Separate implementation tests are still required. No human audited the code.
