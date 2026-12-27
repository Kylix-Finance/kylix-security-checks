# How much USDC could Kylix spend after one deposit?

**Zero from this allowance at the end of the deposit block.** One wallet approved 0.1 USDC for the Kylix lending contract on Polkadot Hub. The wallet then supplied 0.1 USDC. For this one deposit the wallet balance fell and the contract balance rose by that amount.

An allowance is permission to spend tokens. These are the amounts the token contract reported at the end of each block.

| When | Hub block | Allowance |
| --- | ---: | ---: |
| Before approval | 24,730,185 | 0 USDC |
| [Approval](https://blockscout.polkadot.io/tx/0x5a35cb7b5df08a111aab6550ae301cd4a3ce1936cb8a96b0f260142a42778ba8) | 24,730,186 | 0.1 USDC |
| Before supply | 24,730,224 | 0.1 USDC |
| [Supply](https://blockscout.polkadot.io/tx/0x1a7ab3225860a79ddc0305ca6fb4ff5b4065d1117938c58cabd539a3b559a08b) | 24,730,225 | 0 USDC |

## Repeat the check

With Node 22.22.3, run this from the repository root. You need no wallet, key or installation of packages.

```sh
npm run sec-12
```

Expect `0 -> 100000 -> 100000 -> 0` in the token's smallest units and a final line beginning with `PASSED`. The command reads one public endpoint by default. Set `HUB_SECOND_RPC` to a different provider's HTTPS Hub Ethereum RPC URL to repeat the reads and compare receipts, allowances and balances. The provider must retain historical state. A missing response leaves the check incomplete. Two endpoints can share infrastructure.

The check looks up the two successful transactions in the recorded blocks below the finalized height. It checks the token, spender, amounts, transfer direction and balance changes. A different spender or any allowance left over would fail. It also checks that five deliberately altered copies of the evidence fail for the expected reasons. It sends no transactions.

## Limits

This is partial evidence for SEC-12. It cannot tell you what the wallet displayed, what happened between the sampled blocks, how many shares were credited or what another approval would do. The implementation test is still missing. A passing run relies on the RPC answers.

The check compares the lending proxy and its implementation with HUB-R0001 at the supply block and a recent finalized block. It stops if either differs. Other modules and settings are outside this comparison. This observation is outside the signed report. No human audited the code.
