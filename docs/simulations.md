# Lending risk simulations

**These are calculations with invented amounts, not promises.** They did not happen, they do not test the live app, and they do not say how likely an event is. Real losses could be larger.

Two words you need:

- **Price source:** a service that tells Kylix what a token is worth. Kylix compares two of them.
- **Liquidation:** when collateral is no longer worth enough, someone else repays part or all of the loan and receives collateral in return. This is meant to limit losses for the people who deposited, but it can come too late.

| If this happens | In our example |
| --- | --- |
| The two price sources disagree too much | New loans, liquidations and withdrawals of collateral that backs a loan stop. Repaying and depositing stay possible |
| A price is missing or too old | The same actions stop. Repaying, depositing, and withdrawing without a loan stay possible |
| Collateral loses 40% of its price in one hour, and liquidations do not work during that hour | The simulated loss is 18,888 of 200,000 tokens, about 9%. This assumes that a second liquidator with enough money arrives one minute later. Without one, the loss is unknown |
| The same fall, but liquidations work again after 0, 5, 15 or 30 minutes | No loss at the end of the example. A debt of 16,250 is still open, or 32,500 if no second liquidator with enough money arrives. Lenders could lose money if it is not repaid later |
| USDC, a token meant to be worth one dollar, falls in price. Loan and collateral are both USDC | Lenders are still owed the same number of USDC, but each one is worth less |
| 100 is owed, only 93 can be recovered, and Kylix has 2 in reserve | The reserve pays 2 and lenders lose 5 |

If we do not know how much can be recovered, we show the loss as unknown, never as zero. [See how we calculate losses](economics.md).

## Verify the signed report (HUB-R0002)

On Linux x64 with Git, Node.js 22, npm, curl, tar and the GitHub CLI installed, run these commands without a wallet. [How verification works](verify.md) explains what the checks can establish, the tools downloaded and which services supply the data.

```bash
git clone https://github.com/Kylix-Finance/kylix-security-checks.git
cd kylix-security-checks
bash test/official-report.sh HUB-R0002
```

## Repeat just the six calculations

You need a computer with internet, [Git](https://git-scm.com/downloads) and [Node.js 22](https://nodejs.org/en/download). You do not need a wallet, and nothing here asks for a key. Open a terminal and run these lines one at a time:

```bash
git clone https://github.com/Kylix-Finance/kylix-security-checks.git
cd kylix-security-checks
npm ci --ignore-scripts
npm run examples
```

Your computer calculates the six examples again and tells you whether the numbers match the ones we recorded. If one is different, please [tell us](../SECURITY.md).

To repeat the rounding test, run `npm run sec-09`. It takes about six minutes, plus the first download of its test tools. On Windows, macOS or an ARM computer, install [Foundry](https://getfoundry.sh) first. [What it checks, and what it does not](../proofs/sec-09/README.md).

Kylix also runs [the automatic tests of this repository on a new GitHub computer](https://github.com/Kylix-Finance/kylix-security-checks/actions/workflows/clean-machine.yml) each time this repository is updated. The second campaign includes the rounding test in that run.
