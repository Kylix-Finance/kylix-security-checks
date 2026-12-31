# Does my deposit buy the right number of shares?

Run `npm run sec-05` from the repository root with Node 22.22.3. No wallet or key is needed. On Linux x64 the command downloads checked copies of Forge and Solidity. On other platforms install Foundry first.

The check compares two kinds of evidence.

- In a local copy of the Hub lending code, two people deposit USDC, USDt and DOT. For each asset we check a minimum deposit, another person's deposit and a top-up. The wallet debit, amount received and cash credit must agree. We divide the amount by the pool's share price, rounding down, and check the shares returned, credited to the person and added to the pool.
- On Hub, [one USDC deposit](https://assethub-polkadot.subscan.io/tx/0x1a7ab3225860a79ddc0305ca6fb4ff5b4065d1117938c58cabd539a3b559a08b) at block 24,730,225 moved 0.1 USDC and added 10²³ share units. The [cash and share check](../sec-21/README.md) repeats that observation and the later withdrawal. Five altered records must fail for the expected reasons, including a one-unit error in the depositor's shares.

The last line starts with `PASSED` only if both parts finish. The default uses a public RPC. To compare the historical results through two providers, set `HUB_SECOND_RPC` to a different Hub Ethereum HTTPS endpoint with historical state. The caller must check that the providers are independent.

## Limits

We check 11 contract code hashes against the current reviewed code in [core.json](../core.json) and compare pool settings at a recent finalized block. Like the [rounding test](../sec-09/README.md), the local examples use invented accounts, prices, exact-transfer tokens, open caps and initially empty pools. They do not establish that deposits are currently enabled or that every deposit works. Only USDC has a real receipt here. The comparisons rely on RPC answers.

[HUB-R0002](../../reports/HUB-R0002/README.md) includes this check for the earlier code. [HUB-R0003](../../reports/HUB-R0003/README.md) includes the result on the current code. No human audited the code.
