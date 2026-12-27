# Did the balances change during one upgrade?

At Hub block 24,346,966 the contract that handles lending changed. The three pool records matched the previous block. The pools had no outstanding loans or user deposits. The contract held 10,000 raw units each of USDC and USDt and zero DOT at both blocks. Its recorded authorities, guardians, pause mode and price router also matched.

**What about an existing loan?** We used a local copy of the earlier code. One account deposited 100 USDC and borrowed 30 USDt from a pool where another account deposited 100 USDt. We switched the copy to the later implementation. The two accounts' positions, pool records, protected seed status, authorities and guardians matched their values immediately before the switch.

## Repeat the comparison

From the repository root with Node 22 and the [SEC-09 prerequisites](../sec-09/README.md), run

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm run sec-11
```

Expect two passing local tests and a final PASSED line. Set HUB_SECOND_RPC to a second Hub Ethereum RPC with historical reads to compare providers. Two native providers confirm the recorded transaction. The check reads the implementation slot on both sides, verifies the ten earlier code hashes in previous.json and compares the later deployment with the pinned code. It also checks that three changed copies of the records fail comparison.

The funded test uses invented accounts, local tokens, settings and price inputs. It sends no Hub transaction. This covers one upgrade and selected records. It cannot establish what happens to every account or in a future upgrade. No human audited the code. These results are outside the signed HUB-R0001 report.
