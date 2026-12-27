# Kylix security checks

**See what could go wrong with money in Kylix, what we have checked, and how to repeat the checks yourself.**

[Kylix](https://www.kylix.finance) is a lending app on Polkadot Hub. Some people deposit tokens to earn interest. Others borrow them, and put up tokens of their own as a guarantee, called collateral. Programs on the blockchain, called smart contracts, apply the rules.

## Why this exists

Before you deposit, you should know how you could lose money, and you should not have to take our word for it. Here we publish what we check, the losses we found in our examples, and what we have not proven yet.

## Where we are today

| Question | Answer |
| --- | --- |
| Is there an official security report? | **Yes, the first one:** [HUB-R0001](https://github.com/Kylix-Finance/kylix-security-checks/releases/tag/HUB-R0001), 27 December 2026. It describes Kylix on that day and counts as out of date after 26 January 2027, 00:58 UTC, or earlier if Kylix changes. All 6 examples gave the expected results, but **none of the 24 safety checks we planned is fully proven yet**. **[See it in charts](reports/HUB-R0001/README.md)** |
| Has a person outside Kylix checked this? | **No such check has been published** |
| Is this an audit? | **No.** Kylix chose, wrote and runs these checks |
| Does this prove that Kylix is safe? | **No.** You can lose money in any lending app |
| What was added after that report? | **[A test of how Kylix rounds amounts](proofs/sec-09/README.md)**, one of the 24 checks. It runs the contract code that is on Polkadot Hub, with invented accounts and amounts, and it passed on 27 December 2026. It is not part of the signed report, and it says nothing about other risks |
| What happened to one USDC approval? | [Compare eight wallet plans and one real approval](proofs/sec-12/README.md). This is partial evidence for SEC-12, outside the signed report. |
| Did the token transfers match the records? | [Check USDC cash and shares and compare two providers](proofs/sec-21/README.md). This is partial evidence for SEC-21, outside the signed report. |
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
| What can I use now? | Six calculated examples, tests of rounding, deposits and withdrawals, two USDC checks, a browser build comparison and recovery observations. They cannot tell you whether your own deposit is safe |

## What the next report will check

The [second campaign](docs/technical.md#second-campaign) brings 13 separately published checks into the reporting process. For example, you can compare a real USDC deposit with local deposit examples for three assets. The current scope keeps all 24 questions and their original evidence requirements. A result only covers the examples actually checked. No human audited the code.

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

## Check it yourself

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
