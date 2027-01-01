# Check a report yourself

You need Node 22, this repository and a report folder. You do not need a wallet or a Kylix account.

```bash
npm ci --ignore-scripts
node src/verify.mjs --release REPORT_FOLDER \
  --rpc https://asset-hub-polkadot-rpc.n.dwellir.com \
  --eth-rpc https://eth-rpc.polkadot.io \
  --replay \
  --archive ARCHIVE_FOLDER --checkpoint SEQUENCE:DIGEST
```

| Exit code | Meaning |
| --- | --- |
| 0 | The requested verification dimensions matched. Check the separate case outcomes and limits. |
| 1 | Something contradicts the report |
| 2 | Evidence is missing or could not be read |

Each check is separate, and there is no overall score.

| Check | Question |
| --- | --- |
| `integrity` | Are these the files the report describes, and do its rules hold? |
| `provenance` | Did the approved public workflow produce the report? It covers the attempts inside that run. It cannot show that no other run was started |
| `scope`, `release`, `order` | Did the approved publisher record the scope on Hub no later than the start block of the assessment, and the report in a block after its end block? |
| `reproducibility` | Do the public cases give the same numbers on your computer? |
| `code`, `configuration` | Do the contract code and settings that the report read from Hub still have the same values? The second campaign also compares the browser file when replay is enabled |
| `freshness` | Is the assessment still within its validity period? |
| `history` | Is this report in the archive, current and not withdrawn, compared with a checkpoint from another place? |

To check only some of them, add `--require integrity,reproducibility`. Add `--json` for a full machine-readable answer.

**A genuine report can contain failed checks.** Read the case results too.

## The app changed after HUB-R0003

**The live app checks of HUB-R0003 no longer match.** The public app changed later on 31 December 2026, after the report was signed. The report recorded a browser file with SHA-256 `d5d572a16dde800bf164012ea0882ece6a3400ed58a6960e563f3d7a7ffabbd1`. The app now serves `de7215e2aabce5fbc6b2ef5dc00418423638a4b50a7f39a01429c494c99c324a`. The signed report itself is unchanged. Its files, attestation and Hub records can still be verified. The verifier now reports `configuration` as different and `reproducibility` as unknown for it, and names SEC-12, SEC-13, SEC-14 and SEC-22 as the checks to repeat. `npm run sec-22` with the public app address fails for the same reason. HUB-R0003 does not describe the app that is live now.

## Repeating the second campaign

**The live tests of HUB-R0002 can no longer be repeated.** The lending code changed at Hub block 25,073,686 on 30 December 2026, and HUB-R0002 describes the code before that. Its files, attestation and Hub records can still be verified. The verifier now reports `code` and `configuration` as different and `reproducibility` as unknown for it. The app build has changed too. Its original proof files are in the Git tag `HUB-R0002`.

On Linux x64 use Node 22.22.3, npm, tar and the GitHub CLI. With `--replay`, a trial of the current campaign runs the reviewed scripts from your local checkout, including local contract examples. On first use the tools download Foundry and Solidity and compare the downloaded bytes with the digests in the repository. See [the setup instructions](../proofs/sec-09/README.md) for other platforms. Allow several minutes. No wallet is used.

The verifier only accepts a catalog from this checkout. It never runs a command from the downloaded report. The public scripts use their own fixed RPCs and the public app even if you supply a different RPC for the release comparison. To repeat the six offline calculations alone, run `npm run replay`. The first report can still be replayed from the copy in `reports/HUB-R0001/data`. When checking a historical release, use its original checkpoint and verifier revision. A newer checkpoint should refuse a history that ends too early.

## Repeat our clean-machine check

```bash
bash test/clean-machine.sh
```

It downloads this repository again into an empty folder without an account and runs the tests. Then it makes a trial report, compares it with Hub, changes one result and requires the verifier to refuse it. The [Clean machine](https://github.com/Kylix-Finance/kylix-security-checks/actions/workflows/clean-machine.yml) workflow runs the same script on a new GitHub server after every change. Reading its log needs a free GitHub account, and GitHub deletes old logs.

The trial omits the attestation and Hub records. Run `bash test/official-report.sh HUB-R0003` to download the latest signed release and check all ten dimensions. It is a partial report, so the verifier prints its label with every gap. Since the app changed on 31 December 2026 the command ends with exit code 1 in its second step, because `configuration` no longer matches and the app proof can no longer be repeated. See [the note on HUB-R0003](#the-app-changed-after-hub-r0003). For HUB-R0002 three dimensions can no longer match since the changes of 30 December: `code`, `configuration`, which includes the app build, and `reproducibility`. Install GitHub's `gh` tool. No login is required. Set `HUB_ETH_RPC` to choose the Ethereum endpoint used for the deployment comparison.

The current archive includes all three reports. The downloads of the first two predate the new checkpoint. To check HUB-R0002 against its own checkpoint, use `bash test/official-report.sh HUB-R0002 be3fccab3038222ead6ba49e4e0a4138d6c00abd`. For HUB-R0001 use `bash test/official-report.sh HUB-R0001 778b93da2781a17e6497f32707a95ced600b98a3`. These use the old checkpoints and still compare the live deployment and the expiry date. A later change or expiry can prevent a match.

## What you still trust

- For the current campaign, observations beyond the models require an intact report, GitHub provenance and repeated proof commands. The verifier repeats the comparison with operator records. It cannot confirm the original operator measurement independently. The current verifier repeats none of these commands for HUB-R0002, because the code has changed.
- Receipt and deployment comparisons use the RPCs you choose. The second campaign also relies on fixed public RPCs for its functional checks. The tool checks the publisher's signature and the block header, but it does not check Polkadot consensus or prove that the transaction is inside that block. A node you operate can supply the receipt and deployment comparisons.
- `policy/trust.json` names the approved publisher and the approved workflow. Get it from more than one place. It must never come from the report folder.
- `provenance` uses GitHub's `gh` tool and trusts GitHub's signing service.
- Someone who controls every Kylix channel could hide a whole campaign. Compare the history with a checkpoint that someone else keeps.
