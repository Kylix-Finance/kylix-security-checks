# How this repository works

| Part | What it does |
| --- | --- |
| `catalog/hub.json` | Lists 24 security controls for Kylix on Polkadot Hub, and the cases that test them |
| `cases/hub/`, `src/replay.mjs` | Six synthetic scenarios, replayed without network access or keys. `src/examples.mjs` prints them for people |
| `src/assess.mjs` | Runs the scenarios, reads 45 contract values at one finalized Hub block and writes a report |
| `src/verify.mjs` | Checks a report without trusting the Kylix website. [What you still trust](verify.md#what-you-still-trust) |
| `src/anchor.mjs`, `src/receipt.mjs` | Prepares and checks the records on Hub. Never signs |
| `src/archive.mjs`, `src/history.mjs` | Keeps the reports added to it, including failed and withdrawn ones, and records cancelled campaigns |
| `src/report-page.mjs`, `reports/` | Draws the charts of a report from its own files, as a page for GitHub and as one that works offline. They are only for reading |
| `proofs/sec-09/` | Tests how the live contract code rounds amounts. [What it shows and its limits](../proofs/sec-09/README.md) |
| `src/reconcile.mjs` | Lists what is missing before a report is complete, and who owns it |

## What is not proven yet

- **No control is marked as passed.** The six scenarios are models and cover only 4 of the 24 controls: SEC-01, SEC-02, SEC-20 and SEC-24. Each control also needs evidence from the contracts, from operators or from finalized Hub blocks, which is not included yet.
- **There is one official report, `HUB-R0001`.** The publisher signed its scope in Hub block 24,921,908 and the report in block 24,922,697, both on 27 December 2026. It comes from run 52034820887. The `Assess Hub` workflow is approved in `policy/trust.json`. Its run of 26 December, named `HUB-R9999`, was a trial and not an official report. Two earlier runs for `HUB-R0001`, 52032540189 and 52033700726, were not published, because the report did not state its limits clearly enough. Their case results were the same. GitHub removes their files after a time. A Hub record stays "unknown" until its receipt is available, final and checkable.

## Run the tests

```bash
npm ci --ignore-scripts
npm test
node src/replay.mjs --catalog catalog/hub.json
```

The replay prints each result and a digest of all results. It exits with 0 when every scenario matches its expectation and 1 when one does not. The digest contains no time, so two runs of the same revision print the same value.

After changing a scenario or `catalog/source.json`, run `npm run build` to rebuild `catalog/hub.json`.

To repeat everything from an empty folder, see [our clean-machine check](verify.md#repeat-our-clean-machine-check).
