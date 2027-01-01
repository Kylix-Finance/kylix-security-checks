# Kylix security reports

![Kylix · Polkadot Hub · Security reports](docs/images/security.png)

Explore how Kylix checks deposits, withdrawals and borrowing on Polkadot Hub. Each report shows what we observed and what still needs testing.

<!-- reports:start -->
**[Read HUB-R0003 →](reports/HUB-R0003/README.md)** · [Report history](#report-history) · [Download offline HTML](https://github.com/Kylix-Finance/kylix-security-checks/releases/download/HUB-R0003/HUB-R0003.html)

## Latest published assessment · 31 Dec 2026

**This is a partial report.** Only 35 of its 52 cases have evidence, and it names every gap. It covers the lending code active since 30 December 2026. It shows no real loan, repayment, interest or withdrawal of DOT or USDt on Hub. Those were checked only in local tests. The deposits and the withdrawal it checked on Hub took place before that change.

**Kylix has changed since this report was signed.** The browser file of the public app and the minimum governance delay are different now, so some live checks of this report no longer match. The signed report itself is unchanged. [What changed and what you can still verify](docs/verify.md#changes-after-hub-r0003)

| Passed in the examples tested | Partially checked | Awaiting evidence |
| :---: | :---: | :---: |
| **11** | **8** | **5** |

Kylix designed and ran these checks. No human audited the code. You could lose some or all of your deposit. [Explore the risk simulations](docs/simulations.md).

This assessment expires on 30 Jan 2027 at 08:12:35 UTC, or sooner if a relevant change occurs.

## Report history

| Report | Assessed | What changed | Release |
| --- | --- | --- | --- |
| [HUB-R0003](reports/HUB-R0003/README.md) | 31 Dec 2026 | Partial report on the lending code changed on 30 December 2026 | [Files](https://github.com/Kylix-Finance/kylix-security-checks/releases/tag/HUB-R0003) |
| [HUB-R0002](reports/HUB-R0002/README.md) | 28 Dec 2026 | Contract tests, Hub transactions and app observations | [Files](https://github.com/Kylix-Finance/kylix-security-checks/releases/tag/HUB-R0002) |
| [HUB-R0001](reports/HUB-R0001/README.md) | 27 Dec 2026 | Six economic simulations | [Files](https://github.com/Kylix-Finance/kylix-security-checks/releases/tag/HUB-R0001) |

![HUB-R0003 had 11 passed in scope, 8 partial and 5 pending. HUB-R0002 had 7 passed in scope, 8 partial and 9 pending. HUB-R0001 had 0 passed in scope, 4 partial and 20 pending.](docs/images/coverage.svg)

The first report counted every check a simulation touched. From the second report, simulations count only where the check calls for one. The bars show evidence coverage. They do not measure the likelihood of loss. [How we count checks](docs/technical.md#third-campaign)
<!-- reports:end -->

## Your questions

- [How does Kylix record my deposit?](proofs/sec-05/README.md) Follow a USDC deposit from the wallet to the lending pool.
- [When can I withdraw?](proofs/sec-04/README.md) Compare an actual withdrawal without debt with a simulated loan.
- [How much could I borrow?](proofs/sec-03/README.md) Walk through an example using 100 USDt as collateral.
- [How does interest change my balance?](proofs/sec-17/README.md) See how a simulated loan changes over time.
- [What am I approving in my wallet?](proofs/sec-12/README.md) Compare eight examples with a USDC approval on Hub.

**Looking for KLX?** The [token guide](https://github.com/Kylix-Finance/klx-token) covers the contract address, supply, transfers and approvals. You can [verify the deployed token](https://github.com/Kylix-Finance/klx-token#verify-klx-yourself) without a wallet. These lending reports do not certify KLX.

<details>
<summary>More checks, verification and developer guides</summary>

- **Balances** · [Rounding](proofs/sec-09/README.md) · [Transfers](proofs/sec-21/README.md) · [Overpayment](proofs/sec-06/README.md)
- **Operations** · [Upgrades](proofs/sec-11/README.md) · [Permissions](proofs/sec-10/README.md) · [Pauses](proofs/sec-24/README.md) · [Browser build](proofs/sec-22/README.md) · [Recovery](proofs/sec-19/README.md)
- **Verification** · [Check a signed report](docs/verify.md) · [Repeat the simulations](docs/simulations.md#repeat-just-the-six-calculations) · [Automated tests](https://github.com/Kylix-Finance/kylix-security-checks/actions/workflows/clean-machine.yml)
- **Method and publication** · [Technical guide](docs/technical.md) · [Hub records](docs/hub-publication.md) · [Release process](docs/release.md)

</details>

## Report a security concern

Email **[info@kylix.finance](mailto:info@kylix.finance)** privately. Please avoid posting details in a public issue. [What to include](SECURITY.md)

[Kylix](https://www.kylix.finance) · [Apache-2.0 licence](LICENSE)
