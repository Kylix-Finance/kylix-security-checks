# Can I withdraw money that backs a loan?

A loan can limit a withdrawal. Run `npm run sec-04` with Node 22.22.3 from the repository root to check one example. You need no wallet or key. The command downloads checked tools on Linux x64. Install Foundry first on other systems.

## What the test checks

In a local copy of the lending code, a depositor puts in 100 USDC and borrows 30 USDt. Both tokens are priced at one dollar. The collateral factor is 75%.

| Requested withdrawal | USDC that would remain | Borrowing limit | Expected result |
| --- | ---: | ---: | --- |
| 50 USDC | 50 | $37.50 | Paid |
| Another 20 USDC | 30 | $22.50 | Refused because $30 is owed |

The second request must return the expected debt and limit with the refusal. The checked balances, shares and debt must stay unchanged. Separate examples withdraw part and then all of a debt-free deposit for USDC, USDt and DOT. The test calculates the shares to remove and compares them with the wallet and pool records. It checks the actual payment too.

The [historical observation](../sec-21/README.md) checks a [0.1 USDC withdrawal at Hub block 24,730,299](https://assethub-polkadot.subscan.io/tx/0xa424f21d45e72ed326d2c6b80d5acb606bebe58c4b347d6e730162c767b83867). The replay rejects five altered records, including an incorrect withdrawal share count. Set `HUB_SECOND_RPC` to another provider's HTTPS Hub Ethereum endpoint with historical state to compare two sets of answers. The default uses one public endpoint.

## What a pass means

The last line starts with `PASSED` only when both parts finish. The real withdrawal involved no debt. Only the local example checks a withdrawal limited by a loan. It uses [the same local setup as the deposit check](../sec-05/README.md), with invented balances, prices, open caps and substitute tokens. It checks the contract hashes and relevant pool settings against a recent finalized block. It cannot predict what another wallet can withdraw and relies on the RPC answers.

This check is included in [HUB-R0002](../../reports/HUB-R0002/README.md). No human audited the code.
