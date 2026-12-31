# Kylix security report HUB-R0003 · Partial report

> **This is a partial report. 11 of 24 checks passed in the examples tested, 8 are partial and 5 have no evidence yet. Of 52 cases, 35 have evidence. None failed.**

**Kylix chose, wrote and ran these checks. No human audited the code. You could lose some or all of your deposit.**

The report describes Polkadot Hub on 31 December 2026, 08:14:39 UTC. It expires on 30 January 2027, 08:12:35 UTC, or earlier if Kylix changes.

![11 passed, 8 partial, 5 pending](checks.svg)

## Passed in the examples tested: 11

Every kind of evidence that these checks need is present. A pass covers only the examples in this report.

| Check | What it must show | Cases with evidence |
| --- | --- | --- |
| **SEC-04** Is credit assigned correctly and can I withdraw? | Withdrawals reduce the correct entitlement and respect collateral requirements. | HUB-SEC-04-HUB, HUB-SEC-04-TEST |
| **SEC-05** Is credit assigned correctly and can I withdraw? | Deposit credit matches the assets received and the shares issued. | HUB-SEC-05-HUB, HUB-SEC-05-TEST |
| **SEC-07** When can liquidation occur and who bears a shortfall? | Healthy positions stay protected, and debt reduction matches the collateral transferred. | HUB-SEC-07-TEST |
| **SEC-08** What backs my lending balance? | Accounting stays consistent across external calls and rejected operations. | HUB-SEC-08-TEST |
| **SEC-09** What backs my lending balance? | Rounding stays within approved asset precision, and remainders are accounted for. | HUB-SEC-09-TEST |
| **SEC-10** Who can upgrade, pause or change rules? | Administrative changes require the approved authority. | HUB-SEC-10-HUB, HUB-SEC-10-TEST |
| **SEC-11** Who can upgrade, pause or change rules? | Authorized upgrades preserve positions, balances and configuration. | HUB-SEC-11-FUNDED, HUB-SEC-11-HUB, HUB-SEC-11-TEST |
| **SEC-12** Does the wallet authorize the intended action? | Token, spender, amount and remaining allowance match the approved action. | HUB-SEC-12-HUB, HUB-SEC-12-TEST |
| **SEC-20** When can liquidation occur and who bears a shortfall? | Healthy and delayed recovery are compared, with gross gaps, reserves and remaining losses shown separately. | HUB-RESERVE-ORDER, HUB-SAME-ASSET-DEPEG, HUB-SEC-20-TEST, HUB-SETTLEMENT-DELAY, HUB-UNKNOWN-RECOVERY |
| **SEC-23** Is credit assigned correctly and can I withdraw? | Unrelated accounts keep their balances, permissions and positions. | HUB-SEC-23-TEST |
| **SEC-24** Who can upgrade, pause or change rules? | Emergency restrictions match their intended scope, and repayment stays available where specified. | HUB-REPAY-WITHOUT-PRICE, HUB-SEC-24-HUB, HUB-SEC-24-TEST |

## Partially checked: 8

Some evidence is present, but something is missing. These checks do not count as passed.

| Check | What it must show | Missing |
| --- | --- | --- |
| **SEC-01** Does Kylix use correct prices? | Hub prices match approved valuation rules and independent reference evidence. | No price on Hub was compared with independent sources. |
| **SEC-02** Can I repay when a price is unavailable? | Price outages and recovery are visible, and actions that need no price stay available. | No verified record shows a price interruption, its recovery and that repayment stayed available, neither live nor in an isolated run. The settings of the services it depends on were not confirmed. |
| **SEC-03** How do borrowing limits, repayment and interest behave? | Each approved debt amount stays within collateral capacity, and a refusal changes nothing. | No finalized loan on Hub was checked. |
| **SEC-06** How do borrowing limits, repayment and interest behave? | Repayments and refunds match receipts and the resulting debt. | No finalized repayment on Hub was checked. |
| **SEC-17** How do borrowing limits, repayment and interest behave? | Interest matches elapsed time and documented rounding. | No interest on a finalized Hub loan was checked. |
| **SEC-19** Can I identify the serving build and recovery state? | Service dependencies and recovery are documented and measured. | Recovery of the services beyond the browser was not measured. The settings of the services it depends on were not confirmed. |
| **SEC-21** What backs my lending balance? | Actual token movements match booked amounts for each supported asset. | No DOT withdrawal on Hub was checked, only a local one. No USDt withdrawal on Hub was checked, only a local one. |
| **SEC-22** Can I identify the serving build and recovery state? | The serving build matches reviewed source, dependency locks and build records. | The settings of the services it depends on were not confirmed. |

## Awaiting evidence: 5

There is no evidence of the kind that these checks need.

| Check | What it must show | Missing |
| --- | --- | --- |
| **SEC-13** Does the wallet authorize the intended action? | Network, target, method, recipient and value match what the user confirmed. | No finalized transaction was compared with what the user confirmed in the wallet. No local test compares a wallet request with what the user confirmed. |
| **SEC-14** Does the wallet authorize the intended action? | Signed authorizations are bound to their owner, expire and work once. | Signed authorizations were not tested. |
| **SEC-15** Who controls governance, staking and rewards? | Reward distributions stay within funded entitlements, and claims reconcile. | Rewards on Hub were not checked. The reward rules were not tested. The settings of the services it depends on were not confirmed. |
| **SEC-16** Who controls governance, staking and rewards? | Staked tokens and borrower benefits match eligible positions. | Staking on Hub was not checked. The staking rules were not tested. The settings of the services it depends on were not confirmed. |
| **SEC-18** Who controls governance, staking and rewards? | Governance receipts, votes and execution match the approved authority. | Governance receipts, votes and execution on Hub were not checked. The rules for governance receipts, votes and execution were not tested. |

## What to keep in mind

- The report covers the lending code that has been active since Hub block 25,073,686 on 30 December 2026. The local contract tests run that code.
- The USDC deposit and withdrawal and the DOT and USDt deposits on Hub took place before that change.
- Of the eight recorded approval plans, four ask for an approval. The other four deposit directly, because the existing allowance was enough.

## What the report says about its own limits

> PARTIAL REPORT. 35 of 52 cases have evidence. Cases without evidence: HUB-SEC-01-HUB, HUB-SEC-02-OPS, HUB-SEC-03-HUB, HUB-SEC-06-HUB, HUB-SEC-13-HUB, HUB-SEC-13-TEST, HUB-SEC-14-TEST, HUB-SEC-15-HUB, HUB-SEC-15-TEST, HUB-SEC-16-HUB, HUB-SEC-16-TEST, HUB-SEC-17-HUB, HUB-SEC-18-HUB, HUB-SEC-18-TEST, HUB-SEC-19-SERVICES, HUB-SEC-21-DOT-OUT, HUB-SEC-21-USDT-OUT. Service settings not confirmed: service-api, service-oracle-a, service-oracle-b, service-rewards, service-staking, service-web, service-worker. No check that depends on them counts as passed.

- A pass applies only to the examples in this report. Six models use synthetic inputs. Local contract tests use Hub code with invented positions, active pools and open caps.
- This report contains no verified finalized loan, repayment or interest observation on Hub.
- The historical USDC deposit and withdrawal used no collateralized loan. For DOT and USDt only one deposit each was checked. No withdrawal of DOT or USDt on Hub was checked. One recorded upgrade involved empty pools. The later one, at Hub block 25073686, involved three pools with small deposits from one account and no loan.
- An account can owe only one asset at a time. To check the arithmetic of a write-off, the local rounding test changes a stored setting that the live contract refuses to change.
- The rounding test covers the booked amounts. It does not notice a wrong rounding direction in three other contracts, so this report makes no statement about it.
- Two native providers confirm historical transaction inclusion. The historical lending state comparisons use one Ethereum RPC. These observations cannot establish every balance or action.
- USDC and USDt doubles use finite allowances with a local Core proxy. These examples establish neither live token behavior nor wallet intent. The liquidation example measures a claim, not its later redemption.
- The separate local loss test uses 60 price ticks at fixed time, zero reserves, 65 USDC borrowed against 100 USDt and a 40% decline. Outstanding debt can still become a loss.
- No human has audited the contract code.
- USDC borrowing was closed at Hub block 25104994.
- In the cases, "allowed" means that the price rule permits the action. Other limits can still refuse it.
- In one synthetic case the price falls 40% in one hour, liquidation is down for 60 minutes and lenders lose 18,888 of 200,000. It assumes no buffer, no reserves, payments rounded up to whole units and a second liquidator at minute 61. Real losses could be larger.
- In the same case with outages of 0, 5, 15 and 30 minutes no loss is shown, because 16,250 of unpaid debt counts as recoverable.
- The browser file was fetched again. Other build comparisons rely on an operator record. Four isolated browser recovery examples cannot establish recovery of all services.
- The eight recorded approval plans are from the earlier app revision 1c7f53b5. The operator observations predate this run. This assessment repeats the comparisons and does not independently rebuild the app or repeat an outage.
- Hub ran version 2008000 at that block. The verifier does not check whether it has changed since.
- The release snapshot compares 45 contract values, from one RPC at Hub block 25104994: 21 code hashes, 1 stored proxy address and 23 results of read functions or parts of them. The verifier counts the code of the two price sources as configuration, not as code.

## Who reviewed it

A separate OpenAI Codex session (GPT-6, selected model gpt-6.3-astra) reviewed this exact manifest on 31 December 2026, before it was signed. It checked all 37 listed files, the 52 results, the 18 limits and the coverage for revision e10bfc2ef7def2911da1e7ff3fa55ad61717e731, and calculated the six models again. It accepted the manifest with no blocking corrections. A full replay and the GitHub attestation were checked separately. Kylix reports this review. No second person reviewed the report. No human audited the code. This note is from Kylix and is not part of the signed report.

## Check the official report

This page is only for reading. The signed report is in the JSON files of [HUB-R0003](https://github.com/Kylix-Finance/kylix-security-checks/releases/tag/HUB-R0003), and [data](data) holds a copy. [Verify it yourself](../../docs/verify.md). The SHA-256 digest of the official `manifest.json` is `3a54701cae41e09700293252086cd22b3b248e789ab3550eebda4d30c7c77e37`.
