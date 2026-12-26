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
| 0 | Everything you asked for is proven |
| 1 | Something contradicts the report |
| 2 | Evidence is missing or could not be read |

Each check is separate, and there is no overall score.

| Check | Question |
| --- | --- |
| `integrity` | Are these the files the report describes, and do its rules hold? |
| `provenance` | Did the approved public workflow produce the report? It covers the attempts inside that run. It cannot show that no other run was started |
| `scope`, `release`, `order` | Did the approved publisher record the scope on Hub no later than the start block of the assessment, and the report in a block after its end block? |
| `reproducibility` | Do the public cases give the same numbers on your computer? |
| `code`, `configuration` | Do the contract code and settings that the report read from Hub still have the same values? The replayed cases are models and do not run these contracts |
| `freshness` | Is the assessment still within its validity period? |
| `history` | Is this report in the archive, current and not withdrawn, compared with a checkpoint from another place? |

To check only some of them, add `--require integrity,reproducibility`. Add `--json` for a full machine-readable answer.

**A genuine report can contain failed checks.** Read the case results too.

## Repeat our clean-machine check

```bash
bash test/clean-machine.sh
```

It downloads this repository again into an empty folder without an account and runs the tests. Then it makes a trial report, compares it with Hub, changes one result and requires the verifier to refuse it. The [Clean machine](https://github.com/Kylix-Finance/kylix-security-checks/actions/workflows/clean-machine.yml) workflow runs the same script on a new GitHub server after every change. Reading its log needs a free GitHub account, and GitHub deletes old logs.

It does not check an official report, an attestation or a Hub record. Once an official report exists, `bash test/official-report.sh REPORT_ID` downloads and checks it, with its attestation, both Hub records and its history. It needs GitHub's `gh` tool, but no login. Set `HUB_ETH_RPC` to use your own Hub connection.

## What you still trust

- Evidence other than a replayed model earns no credit yet. No check for it exists in this version.
- The Hub answers come from the RPC you choose. The tool checks the publisher's signature and the block header, but it does not check Polkadot consensus or prove that the transaction is inside that block. Run your own node to remove this trust.
- `policy/trust.json` names the approved publisher and the approved workflow. Get it from more than one place. It must never come from the report folder.
- `provenance` uses GitHub's `gh` tool and trusts GitHub's signing service.
- Someone who controls every Kylix channel could hide a whole campaign. Compare the history with a checkpoint that someone else keeps.
