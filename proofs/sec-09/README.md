# Does rounding lose anyone's money?

Tokens have a smallest unit, so Kylix must round. This proof tests **SEC-09**: *rounding stays within approved asset precision, and remainders are accounted for.* It runs the contract code that is live on Polkadot Hub, on your own computer.

**Result on 27 December 2026: every test passed.** In each deposit, loan, repayment and withdrawal, the remainder was at most one transferable unit, and all of it was found again in Kylix's accounts.

This result is not in an official report yet. The signed report [HUB-R0001](../../reports/HUB-R0001/README.md) still says that none of the 24 checks is fully proven. The next report can include this one, with a new scope and new signatures.

## Repeat it

You need internet, [Git](https://git-scm.com/downloads) and [Node.js 22](https://nodejs.org/en/download). On Windows, macOS or an ARM computer, also install [Foundry](https://getfoundry.sh). You do not need a wallet or a key.

```bash
git clone https://github.com/Kylix-Finance/kylix-security-checks.git
cd kylix-security-checks
npm run sec-09
```

It takes about two minutes, plus the first download. The last line must start with `PASSED`. The command:

1. reads 11 Kylix contracts from Hub and checks that their code is the code in report HUB-R0001
2. checks that the test uses the same pool settings as Hub
3. runs 256 random histories of 40 steps, and one fixed history of 2,500 steps. After each history, everybody repays and leaves
4. puts seven rounding bugs into copies of the code, one at a time. The tests must notice each one

If Kylix installs a newer version, the command stops and says so. The proof is only for the version it names.

## What is checked

The test calculates every expected amount itself. Each action below ran at least 21 times for USDC, for USDt and for DOT.

| Action | What must be true |
| --- | --- |
| Deposit, borrow, withdraw a chosen amount | The remainder is at most 0.000001 USDC or USDt, or 0.000000000000000001 DOT |
| Repay, withdraw everything, take out liquidated collateral, close a leftover | The remainder is at most one transferable unit: 0.000001 USDC or USDt, or 0.0000000001 DOT |
| Interest | Borrowers' interest equals what lenders, reserves and the rounding buffer receive. Reserves get 10%, rounded down |
| Reserves and added capital | The amount that moves is exact |
| Liquidation | The liquidator never receives more than the repaid value plus 8%. Rounding makes it at most a few of the smallest units less |
| Loss | The buffer pays first, then reserves, then lenders. What rounding takes on top stays in the buffer |
| After every step | Cash plus loans equals deposits plus reserves plus buffer. Kylix really holds that cash. Nobody's share is missing |
| After everybody leaves | The money left is exactly the reserves plus the buffer |

The rounding buffer is an account inside each pool. It keeps the remainders and is the first to pay for a loss.

"Smallest unit" is the smallest amount the contracts can count. For DOT, Hub can only transfer 100,000,000 of them at a time. That is the transferable unit.

Interest and losses are shared through one number for the whole pool. Rounding that number can move more than one unit from lenders to the buffer: one unit, plus one for each 10^36 pool shares. That is one more for each 10^18 units deposited when a pool starts, and more after large losses. Kylix refuses a loss that would round away more than 1,000,000,000 units.

## What this does not show

- **Tests are not a mathematical proof.** They try many cases, not all of them.
- **No human has audited the code.** AI models wrote and reviewed this proof for Kylix.
- The code runs in a standard Ethereum test program, not in Hub's own. The accounts, amounts, prices and tokens are invented. The test tokens always transfer the exact amount.
- All pools and borrowing are open in the test. On Hub, they can be closed or limited.
- The largest single deposit in the test is about 20 million tokens. Larger amounts are not tested.
- Payments with a signed permission, payments through the forwarding contract, and Hub's own minimum balances are not part of this test. Neither are assets added later.
- It says nothing about other risks, such as wrong prices or bad debt.

Kylix's source code is not public yet, so this proof uses the code on Hub instead.

Found a mistake? [Tell us](../../SECURITY.md).
