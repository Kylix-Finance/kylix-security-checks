# Kylix security report HUB-R0002

**7 passed in scope, 8 partial, 9 pending.** Kylix chose and ran these checks. No human audited the code. You could lose some or all of your deposit.

The report describes 28 December 2026. It counts as out of date after 27 January 2027, 01:14:55 UTC, or earlier if Kylix changes.

![7 passed in scope, 8 partial, 9 pending.](checks.svg)

A pass covers only the examples tested. A partial check has some eligible evidence but still needs another kind of evidence or a case to be completed. A pending check has no verified evidence of a required kind. Of 25 cases, 24 gave the expected result. Full service recovery remains unmeasured. Several cases can contribute to one check.

## All 24 checks

The report did not measure the service settings used by checks 02, 15, 16, 19, 22. The build result covers the recorded comparison only.

| Check | Evidence | Scope and limits |
| --- | --- | --- |
| SEC-01 · Price agreement | Pending | A price model alone cannot show whether Hub prices match an independent source. |
| SEC-02 · Missing prices | Partial | Models illustrate an outage. Contract behavior and service recovery still need checking. |
| [SEC-03 · Borrowing limits](../../proofs/sec-03/README.md) | Partial | The borrowing limit held locally. A finalized loan on Hub still needs verification. |
| [SEC-04 · Withdrawals](../../proofs/sec-04/README.md) | Passed in scope | The USDC withdrawal involved no debt. A separate local test checked the collateral limit. |
| [SEC-05 · Deposit shares](../../proofs/sec-05/README.md) | Passed in scope | Local deposits credited the expected shares for three assets. The Hub deposit used 0.1 USDC. |
| [SEC-06 · Repayment and refunds](../../proofs/sec-06/README.md) | Partial | The borrower paid only the amount owed in local examples. A live repayment still needs checking. |
| SEC-07 · Liquidation | Pending | A local example still needs to compare debt reduction and collateral moved in a liquidation. |
| SEC-08 · External transfers | Pending | Accounting after a rejected external transfer still needs a local test. |
| [SEC-09 · Rounding](../../proofs/sec-09/README.md) | Passed in scope | Local tests checked rounding and accounted for remainders across 256 sample histories. |
| [SEC-10 · Administration](../../proofs/sec-10/README.md) | Passed in scope | Recorded roles and one completed operation matched expectations. A local test checked a change to limits. |
| [SEC-11 · Upgrades](../../proofs/sec-11/README.md) | Passed in scope | Three pools were empty during the recorded upgrade. Only the local upgrade included a loan. |
| [SEC-12 · Token allowances](../../proofs/sec-12/README.md) | Partial | One USDC allowance returned to zero. Eight saved plans cannot establish current wallet behavior. |
| SEC-13 · Wallet confirmation | Pending | We still need to compare what the user confirmed with the wallet call and the finalized transaction. |
| SEC-14 · Signatures | Pending | The account, expiry and single use of a signed authorization still need a local test. |
| SEC-15 · Rewards | Pending | Reward entitlements and actual claims still need local tests and finalized receipts. |
| SEC-16 · Staking | Pending | Staking balances and borrower benefits still need local tests and finalized receipts. |
| [SEC-17 · Interest](../../proofs/sec-17/README.md) | Partial | A local loan followed the expected interest calculation. A live loan still needs checking. |
| SEC-18 · Governance | Pending | Votes and execution authority still need local tests and finalized receipts. |
| [SEC-19 · Service recovery](../../proofs/sec-19/README.md) | Partial | Four isolated browser checks used saved replies. Recovery across all services remains unmeasured. |
| SEC-20 · Losses | Partial | The models show how shortfalls affect lenders. The implementation still needs checking. |
| [SEC-21 · Token movements](../../proofs/sec-21/README.md) | Partial | Two recorded USDC movements matched balances. Local accounting tests across assets remain open. |
| [SEC-22 · Serving build](../../proofs/sec-22/README.md) | Passed in scope | The main browser file matched the build. Other comparisons rely on dated operator records. |
| SEC-23 · Other accounts | Pending | A local test still needs to check that unrelated accounts keep their balances and permissions. |
| [SEC-24 · Emergency restrictions](../../proofs/sec-24/README.md) | Passed in scope | Two Hub changes restored normal operation. Locally, repayment worked in a risk pause and stopped in a full halt. |

## Six calculated examples

These models use invented amounts. They show possible outcomes and cannot predict how likely a loss is.

## Example: liquidations stop for an hour and lenders lose about 9%

Lenders deposited 200,000. The collateral loses 40% of its price in one hour. Each bar shows where the lenders’ money is at the end, by how long liquidations were down.

![In cash, still owed and lost for each delay. The table below has the numbers](delay.svg)

| Liquidations down for | In cash | Still owed | Lost |
| --- | --- | --- | --- |
| 0 minutes | 183,750 | 16,250 | 0 |
| 5 minutes | 183,750 | 16,250 | 0 |
| 15 minutes | 183,750 | 16,250 | 0 |
| 30 minutes | 183,750 | 16,250 | 0 |
| 60 minutes | 181,112 | 0 | 18,888 |

Money still owed could also be lost if it is not repaid later. The example assumes no buffer, no reserves, payments rounded up to whole units and a second liquidator with enough money at minute 61. Real losses could be larger.

## Example: no trusted price, but repaying stays possible

Kylix compares two price sources. In 5 of the 12 situations calculated, the price could be used. In the other 7 it was missing, too old, dated wrongly or the sources disagreed.

| Action | Price can be used | Price cannot be used |
| --- | --- | --- |
| Repay a loan | ✓ Allowed | ✓ Allowed |
| Deposit | ✓ Allowed | ✓ Allowed |
| Withdraw, if you have no loan | ✓ Allowed | ✓ Allowed |
| Take a new loan | ✓ Allowed | **✕ Stopped** |
| Withdraw collateral that backs a loan | ✓ Allowed | **✕ Stopped** |
| Liquidate an unsafe loan | ✓ Allowed | **✕ Stopped** |

“Allowed” covers only the price rule. Other limits can still refuse an action.

## Example: USDC falls to $0.10 and lenders lose 90% of the value

Loan and collateral are both USDC. Lenders are owed the same number of USDC, but each one is worth less. The bars show the value left at each USDC price.

![At $1.00, 100% of the value is left. At $0.90, 90% of the value is left. At $0.60, 60% of the value is left. At $0.10, 10% of the value is left](usdc.svg)

## Example: the reserve pays before lenders

100 is owed and only 93 can be recovered. Kylix has 2 in reserve, so lenders lose 5. This example has no buffer, which would pay before the reserve. It tests only that a reserve is counted once.

![93 recovered, 2 from the reserve, 5 lost by lenders](reserve.svg)

If Kylix does not know how much can be recovered, the report shows the loss as unknown, never as zero.

## What the report says about its own limits

- A pass applies only to the examples in this report. Six models use synthetic inputs. Local contract tests use Hub code with invented positions, active pools and open caps.
- There is no live loan, repayment or interest observation in this report. The USDC deposit and withdrawal used no collateralized loan. The recorded upgrade involved empty pools.
- Two native providers confirm historical transaction inclusion. The contract state comparisons use one Ethereum RPC. These observations cannot establish every balance or action.
- No human has audited the contract code.
- USDC borrowing was closed at Hub block 24965563.
- In the cases, "allowed" means that the price rule permits the action. Other limits can still refuse it.
- In one synthetic case the price falls 40% in one hour, liquidation is down for 60 minutes and lenders lose 18,888 of 200,000. It assumes no buffer, no reserves, payments rounded up to whole units and a second liquidator at minute 61. Real losses could be larger.
- In the same case with outages of 0, 5, 15 and 30 minutes no loss is shown, because 16,250 of unpaid debt counts as recoverable.
- The browser file was fetched again. Other build comparisons rely on an operator record. Four isolated browser recovery examples cannot establish recovery of all services.
- The eight recorded approval plans are from the earlier app revision 1c7f53b5. The operator observations predate this run. This assessment repeats the comparisons and does not independently rebuild the app or repeat an outage.
- Hub ran version 2008000 at that block. The verifier does not check whether it has changed since.
- The release snapshot compares 45 contract values, from one RPC at Hub block 24965563: 21 code hashes, 1 stored proxy address and 23 results of read functions or parts of them. The verifier counts the code of the two price sources as configuration, not as code.

## Who reviewed it

A separate OpenAI Codex session (GPT-6, selected model gpt-6.3-astra) reviewed the financial results, evidence, coverage, limitations and disclosure for revision 778b93da2781a17e6497f32707a95ced600b98a3 on 28 December 2026. It checked all 29 files available before signing, independently calculated the six examples and checked the 45 contract values at both ends of the run. It accepted this exact manifest for publication with no blocking corrections. Kylix reports this review. No provider receipt was checked. No second person reviewed the report. No human audited the code. This note is from Kylix and is not part of the signed report.

## Check the official report

This page is only for reading. The signed report is in the JSON files of [HUB-R0002](https://github.com/Kylix-Finance/kylix-security-checks/releases/tag/HUB-R0002), and [data](data) holds a copy of the files the charts use. The digest of the official `manifest.json` is `ecbe5ab4d25a3da630b9e31bf8c5fb70f82a3e4751405f3f25f13ac6b79565b1`.

A test in this repository draws this page again from those files and fails if anything differs.
