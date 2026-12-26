# Kylix Open Security

A depositor should be able to answer four questions before committing funds. What could happen to my position? What was observed? Can I check it myself? Does it still apply today?

No official report has been published yet.

## What works today

| Part | What it does |
| --- | --- |
| `catalog/hub.json` | Lists 24 security controls for Kylix on Polkadot Hub, and the cases that test them |
| `cases/hub/`, `src/replay.mjs` | Six synthetic scenarios, replayed without network access or keys |
| `src/assess.mjs` | Runs the scenarios, reads 45 contract values from Hub and writes a report |
| `src/verify.mjs` | Checks a report without trusting the Kylix website |
| `src/anchor.mjs`, `src/receipt.mjs` | Prepares and checks the records on Hub. Never signs |
| `src/archive.mjs`, `src/history.mjs` | Keeps every report, including failed, cancelled and withdrawn ones |
| `src/reconcile.mjs` | Lists what is missing before a report is complete, and who owns it |

**No control is marked as passed.** The six scenarios are models. Each control also needs evidence from the contracts, from operators or from finalized Hub blocks, which is not included yet.

**Not in use yet:** the publisher account is registered, but it has signed no record. The `Assess Hub` workflow has never run and is not approved in `policy/trust.json`. Provenance stays "unknown" until the workflow is approved there and a run has an attestation. A Hub record stays "unknown" until its receipt is available.

**No check by someone outside Kylix has been published yet. You can be the first.** The [Clean machine](https://github.com/Kylix-Finance/security/actions/workflows/clean-machine.yml) workflow repeats the public checks on a new GitHub server, without private access. Kylix wrote and runs it, so it is not an outside review or an audit.

## Reproduce

```bash
npm ci --ignore-scripts
npm test
node src/replay.mjs --catalog catalog/hub.json
```

The replay prints each result and a digest of all results. It exits with 0 when every scenario matches its expectation and 1 when one does not. The digest contains no time, so two runs of the same revision print the same value.

After changing a scenario or a control, run `npm run build` to rebuild `catalog/hub.json`.

[Check a report](docs/verify.md) · [How losses are calculated](docs/economics.md) · [Publish on Hub](docs/hub-publication.md) · [Release a report](docs/release.md) · [Report a security problem](SECURITY.md)

Licence: [Apache-2.0](LICENSE)
