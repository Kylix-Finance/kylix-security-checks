# Kylix security report HUB-R0001

**No check is fully proven yet.** Kylix planned 24 safety checks. This report partly covers 4 of them, and 20 are still open.

![Kylix planned 24 safety checks. This report partly covers 4 of them, and 20 are still open.](checks.svg)

“Partly covered” means only that a calculated example touches the check. For 01 and 24, an example is not even one of the kinds of evidence that the check needs.

**This is not an audit. Kylix chose, wrote and ran these checks. The examples use invented amounts and do not run the contracts.** The report describes 27 December 2026. It counts as out of date after 26 January 2027, 00:58:25 UTC, or earlier if Kylix changes.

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

- All cases are models with synthetic inputs. They do not run the contracts.
- No control has complete evidence.
- No human has audited the contract code.
- USDC borrowing was closed at Hub block 24922554.
- In the cases, "allowed" means that the price rule permits the action. Other limits can still refuse it.
- In one synthetic case the price falls 40% in one hour, liquidation is down for 60 minutes and lenders lose 18,888 of 200,000. It assumes no buffer, no reserves, payments rounded up to whole units and a second liquidator at minute 61. Real losses could be larger.
- In the same case with outages of 0, 5, 15 and 30 minutes no loss is shown, because 16,250 of unpaid debt counts as recoverable.
- The app build and the off-chain services are not compared.
- Hub ran version 2008000 at that block. The verifier does not check whether it has changed since.
- Only the 45 contract values listed in this report were read, from one RPC at Hub block 24922554: 21 code hashes, 1 stored proxy address and 23 results of read functions or parts of them. The verifier counts the code of the two price sources as configuration, not as code.

## Who reviewed it

No second person reviewed this report. An AI model, Codex, reviewed it twice: gpt-6.2-sol before it was signed, and gpt-6.3-astra after it was published. The second review calculated all six examples again with the same results, found no reason to withdraw the report, and led to corrections in the text of these pages. This note is from Kylix and is not part of the signed report.

## Check the official report

This page is only for reading. The signed report is in the JSON files of [HUB-R0001](https://github.com/Kylix-Finance/kylix-security-checks/releases/tag/HUB-R0001), and [data](data) holds a copy of the files the charts use. The digest of the official `manifest.json` is `63968178b5ed9826a34f9e50eb3bbe2ff573d9c90cf51360ee76fc7482685c26`.

A test in this repository draws this page again from those files and fails if anything differs.
