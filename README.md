# Kylix security checks

**See what could go wrong with money in Kylix, what we have checked, and how to repeat the checks yourself.**

[Kylix](https://www.kylix.finance) is a lending app on Polkadot Hub. Some people deposit tokens to earn interest. Others borrow them, and put up tokens of their own as a guarantee, called collateral. Programs on the blockchain, called smart contracts, apply the rules.

## Why this exists

Before you deposit, you should know how you could lose money, and you should not have to take our word for it. Here we publish what we check, the losses we found in our examples, and what we have not proven yet.

## Looking for the KLX token?

The [KLX token guide](https://github.com/Kylix-Finance/klx-token) lists the
Polkadot Hub contract address and explains supply, transfers and spending
approvals. You can [compare the published code with the deployed token](https://github.com/Kylix-Finance/klx-token#verify-klx-yourself)
without connecting a wallet. The reports here cover lending risks and do
not certify the KLX token.

## Where we are today

| Question | Answer |
| --- | --- |
| Which report is current? | [HUB-R0002](https://github.com/Kylix-Finance/kylix-security-checks/releases/tag/HUB-R0002), 28 December 2026. **7 passed within the tested examples, 8 partial and 9 pending.** [See all 24 checks and their limits](reports/HUB-R0002/README.md). The assessment expires on 27 January 2027, 01:14:55 UTC, or earlier if a relevant change occurs. |
| Has a person outside Kylix checked this? | **No such check has been published** |
| Is this an audit? | **No.** Kylix chose, wrote and runs these checks |
| Does this prove that Kylix is safe? | **No.** You can lose money in any lending app |
| How are amounts rounded? | [The local rounding tests](proofs/sec-09/README.md) checked precision and remainders over 256 sample histories. |
| What happened to one USDC approval? | [Compare eight wallet plans and one real approval](proofs/sec-12/README.md). This is partial evidence for SEC-12 in HUB-R0002. |
| Did the token transfers match the records? | [Check USDC cash and shares and compare two providers](proofs/sec-21/README.md). This is partial evidence for SEC-21 in HUB-R0002. |
| How much can I borrow against 100 USDt? | [See the local example](proofs/sec-03/README.md). Finalized loan evidence remains open. |
| Does a deposit credit the right shares? | [Check deposits for three assets locally and one historical USDC deposit on Hub](proofs/sec-05/README.md). |
| How does a loan affect withdrawals? | [Compare a local example with a loan and a real withdrawal without debt](proofs/sec-04/README.md). |
| What if I offer more than I owe? | [See the local example](proofs/sec-06/README.md). Finalized loan evidence remains open. |
| Which browser build am I getting? | [Compare the public browser file with the 27 December release observation](proofs/sec-22/README.md). |
| How does time change a loan balance? | [See the local example](proofs/sec-17/README.md). Finalized loan evidence remains open. |
| What if the app cannot read Hub? | [See four browser recovery measurements](proofs/sec-19/README.md). These timings come from isolated examples. |
| What happened during an upgrade? | [Compare the three empty Hub pools and a local example with deposits and debt](proofs/sec-11/README.md). |
| Who can change a lending rule? | [Compare current roles, a completed timelock operation and a local change to pool limits](proofs/sec-10/README.md). |
| Can I repay during a pause? | [Compare a risk pause with a full halt and check two Hub recovery transactions](proofs/sec-24/README.md). |
| What did the first report say? | [HUB-R0001](https://github.com/Kylix-Finance/kylix-security-checks/releases/tag/HUB-R0001) remains available with [its original charts](reports/HUB-R0001/README.md). Its six models touched four checks. The other 20 were pending. |

## How to read the results

A case tests one example. A control is a question that may need several kinds of evidence. In HUB-R0002, 24 of the 25 cases gave the expected result. Recovery across all services is still unmeasured. Seven controls had every required kind of evidence and passed every listed case. For service recovery, the browser observations count as operator evidence, but the check stays partial until recovery across all services is measured.

The [second campaign](docs/technical.md#second-campaign) keeps the same 24 controls. A model now contributes only when the control calls for a model. The report combines six calculations with local contract tests, historical Hub transactions and recorded operator observations. It includes no live loan, repayment or interest measurement. No human audited the code.

## What could happen to my money?

**These are calculations with invented amounts, not promises.** They did not happen, they do not test the live app, and they do not say how likely an event is. Real losses could be larger.

Two words you need:

- **Price source:** a service that tells Kylix what a token is worth. Kylix compares two of them.
- **Liquidation:** when collateral is no longer worth enough, someone else repays part or all of the loan and receives collateral in return. This is meant to limit losses for the people who deposited, but it can come too late.

| If this happens | In our example |
| --- | --- |
| The two price sources disagree too much | New loans, liquidations and withdrawals of collateral that backs a loan stop. Repaying and depositing stay possible |
| A price is missing or too old | The same actions stop. Repaying, depositing, and withdrawing without a loan stay possible |
| Collateral loses 40% of its price in one hour, and liquidations do not work during that hour | **Lenders lose 18,888 of 200,000 tokens, about 9%.** This assumes that a second liquidator with enough money arrives one minute later. Without one, the loss is unknown |
| The same fall, but liquidations work again after 0, 5, 15 or 30 minutes | No loss at the end of the example. A debt of 16,250 is still open, or 32,500 if no second liquidator with enough money arrives. Lenders could lose money if it is not repaid later |
| USDC, a token meant to be worth one dollar, falls in price. Loan and collateral are both USDC | Lenders are still owed the same number of USDC, but each one is worth less |
| 100 is owed, only 93 can be recovered, and Kylix has 2 in reserve | The reserve pays 2 and lenders lose 5 |

If we do not know how much can be recovered, we show the loss as unknown, never as zero. [See how we calculate losses](docs/economics.md).

## Verify the signed report

On Linux x64 with Git, Node.js 22, npm, curl, tar and the GitHub CLI installed, run these commands without a wallet. [How verification works](docs/verify.md) explains what the checks can establish, the tools downloaded and which services supply the data.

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

Your computer calculates the six examples again and tells you whether the numbers match the ones we recorded. If one is different, please [tell us](SECURITY.md).

To repeat the rounding test, run `npm run sec-09`. It takes about six minutes, plus the first download of its test tools. On Windows, macOS or an ARM computer, install [Foundry](https://getfoundry.sh) first. [What it checks, and what it does not](proofs/sec-09/README.md).

Kylix also runs [the automatic tests of this repository on a new GitHub computer](https://github.com/Kylix-Finance/kylix-security-checks/actions/workflows/clean-machine.yml) each time this repository is updated. The second campaign includes the rounding test in that run.

## Found a security problem?

Write to **info@kylix.finance**. Please do not open a public issue. [What to include](SECURITY.md).

## For developers

[How this repository works](docs/technical.md) · [Check a report](docs/verify.md) · [Publish a record on Polkadot Hub](docs/hub-publication.md) · [Release a report](docs/release.md)

Licence: [Apache-2.0](LICENSE)
