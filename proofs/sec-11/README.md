# Did the balances change during an upgrade?

Two upgrades of the lending contract were checked.

**30 December 2026, with real deposits.** At Hub block 25,073,686 the current code was installed. The pools held 0.61 USDC, 0.1 USDt and 0.1 DOT, and nobody had a loan. One account held every share, so its three positions cover all depositors. The three pool records, the contract's own balances, the depositor's position in each pool, the protected seed and write-off settings, the authorities, guardians, pause mode and price router were the same before and after. The [transaction](https://assethub-polkadot.subscan.io/tx/0xdb4f1da65d8e5680e29610fb6f6f210bd21b4f3fd959dda1fdd88d5b975ac778) executed an operation that had waited in the timelock. It was scheduled in block 24,986,540 with the full delay of 48 hours.

**An earlier upgrade, with empty pools.**

At Hub block 24,346,966 the contract that handles lending changed. The three pool records matched the previous block. The pools had no outstanding loans or user deposits. The contract held 10,000 raw units each of USDC and USDt and zero DOT at both blocks. Its recorded authorities, guardians, pause mode and price router also matched.

**What about an existing loan?** We used a local copy of the code that was replaced on 30 December. One account deposited 100 USDC and borrowed 30 USDt from a pool where another account deposited 100 USDt. We switched the copy to the current implementation. The two accounts' positions, pool records, protected seed status, authorities and guardians matched their values immediately before the switch.

## Repeat the comparison

From the repository root with Node 22 and the [SEC-09 prerequisites](../sec-09/README.md), run

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm run sec-11
```

Expect two passing local tests and a final PASSED line. Set HUB_SECOND_RPC to a second Hub Ethereum RPC with historical reads to compare providers. Two native providers confirm the recorded transaction. The check reads the implementation slot on both sides, verifies the ten earlier code hashes in previous.json and funded.json and compares the later deployment with the pinned code. It also checks that three changed copies of the first comparison and eight of the second fail.

The funded test uses invented accounts, local tokens, settings and price inputs. It sends no Hub transaction. This covers two upgrades and selected records. It cannot establish what happens to every account or in a future upgrade. No human audited the code. [HUB-R0003](../../reports/HUB-R0003/README.md) includes the result of 30 December.
