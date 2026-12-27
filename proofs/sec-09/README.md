# Does rounding lose anyone's money?

Tokens have a smallest unit, so Kylix must round. This proof tests **SEC-09**: *rounding stays within approved asset precision, and remainders are accounted for.* It runs the contract code that is live on Polkadot Hub, on your own computer.

**Result on 27 December 2026: every test passed.** In each deposit, loan, repayment and withdrawal, the remainder was at most one transferable unit. Every remainder was in the pool's rounding buffer.

This result is not in an official report yet. The signed report [HUB-R0001](../../reports/HUB-R0001/README.md) still says that none of the 24 checks is fully proven. The next report can include this one, with a new scope and new signatures.

## Repeat it

You need internet, [Git](https://git-scm.com/downloads) and [Node.js 22](https://nodejs.org/en/download). On Windows, macOS or an ARM computer, also install [Foundry](https://getfoundry.sh). You do not need a wallet or a key.

```bash
git clone https://github.com/Kylix-Finance/kylix-security-checks.git
cd kylix-security-checks
npm run sec-09
```

It takes about four minutes, plus the first download. The last line must start with `PASSED`. The command:

1. reads 11 Kylix contracts from the newest final block on Hub, and checks that their code is the code in report HUB-R0001
2. checks that the test uses the same pool settings as Hub
3. runs 256 random histories of 40 steps, one fixed history of 4,000 steps, and three tests in which lenders lose everything. After each one, everybody repays and leaves
4. puts seven rounding bugs into copies of the code, one at a time. The tests must notice each one

If Kylix installs a newer version, the command stops and says so. The proof is only for the version it names.

## What is checked

The test calculates every expected amount and share itself, and keeps its own record of who owns what. The fixed history fails unless each action below happens at least 20 times for USDC, for USDt and for DOT.

| Action | What must be true |
| --- | --- |
| Deposit, borrow, withdraw a chosen amount | The remainder is at most 0.000001 USDC or USDt, or 0.000000000000000001 DOT |
| Repay, withdraw everything, take out liquidated collateral, close a leftover | The remainder is at most one transferable unit: 0.000001 USDC or USDt, or 0.0000000001 DOT. A repayment is the smallest amount that Hub can transfer for that debt |
| Interest | The interest is right for the yearly rate that Kylix chose, to 2 parts in 10^18. All of it goes to lenders, reserves and the rounding buffer. Reserves get 10%, rounded down |
| Reserves and added capital | The amount that moves is exact |
| Liquidation of a part | The liquidator pays the debt they repay, rounded up to one transferable unit. They receive exactly the calculated collateral, never more than the repaid value plus 8%. Rounding makes it at most 0.000003 USDC or USDt less, or 0.0000000001 DOT |
| Liquidation of all remaining collateral | Kylix refuses a payment that is 1% too small to cover the collateral with the 8% on top |
| Loss | The whole remaining loan is closed. The buffer pays first, then reserves, then lenders. What rounding takes on top stays in the buffer. Other people's loans do not change |
| After every step | Cash plus loans equals deposits plus reserves plus buffer. Kylix really holds that cash. Every person in the test owns the calculated shares |
| After everybody leaves | The money left is exactly the reserves plus the buffer, and the 0.01 USDC or USDt that Kylix keeps in the account for Hub |

Some borrowers have two loans or two collaterals, and some collateral is in the same asset as the loan. Some losses happen while an earlier liquidator still has collateral in the pool.

The rounding buffer is an account inside each pool. It keeps the remainders and is the first to pay for a loss.

"Smallest unit" is the smallest amount the contracts can count. For DOT, Hub can only transfer 100,000,000 of them at a time. That is the transferable unit.

Interest and losses are shared through one number for the whole pool. Rounding that number can move more than one unit from lenders to the buffer: one unit, plus one for each 10^36 pool shares. That is one more for each 10^18 units deposited when a pool starts, and more after large losses.

## What this does not show

- **Tests are not a mathematical proof.** They try many cases, not all of them.
- **No human has audited the code.** AI models wrote and reviewed this proof for Kylix.
- **It does not check which interest rate Kylix chooses,** only that the rate is between 3% and 80% a year and that the interest follows from it.
- The code runs in a standard Ethereum test program, not in Hub's own. The accounts, amounts, prices and tokens are invented. The test tokens always transfer the exact amount.
- All pools and borrowing are open in the test. On Hub, they can be closed or limited.
- The largest single deposit in the test is about 20 million tokens. Larger amounts are not tested. Neither are the limits that stop a pool when its numbers become extremely large.
- Payments with a signed permission, payments through the forwarding contract, and Hub's own minimum balances are not part of this test. Neither are assets added later.
- The command trusts the Hub server that it asks. `HUB_ETH_RPC` lets you choose another one.
- It says nothing about other risks, such as wrong prices or loans that nobody liquidates.

Kylix's source code is not public yet, so this proof uses the code on Hub instead.

Found a mistake? [Tell us](../../SECURITY.md).
