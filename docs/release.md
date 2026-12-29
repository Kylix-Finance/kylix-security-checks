# Releasing a report

Repeat this for every app or contract release, a configuration change, a relevant incident, and before a cap increase.

1. Update `catalog/source.json`, run `npm run build` and `npm test`, and get the change reviewed. Merge it into `main` before you publish the scope, because the scope names the digest of `catalog/hub.json` and the workflow runs only from `main`.
2. Publish the scope on Hub. See [Publishing a record on Hub](hub-publication.md).
3. Record the scope in the archive with `publish()`, then start the `Assess Hub` workflow with the scope digest. The workflow reads its own start and end block, runs the cases itself and accepts no results from outside.
4. The files of a run are visible to anyone with a GitHub account as soon as the workflow uploads them, including a completed model run with a failed result. If a functional command stops or a snapshot changes, no report is built. Preserve the workflow log and any files as an interrupted run, investigate the cause and repeat only under a valid scope. They hold model results, public contract examples, historical observations, release measurements and public operator records. Never add a private file or value to the workflow. Before the release approver lists the report as official, every file is inspected and the financial results get an independent AI review. Use the newest frontier model available, name it, and finish this review before the signer signs the report record. If no second person reviewed them, the report page says so.
5. Store the files with `stage()`, in the archive and in a second place. Readers still see the previous report as current.
6. Publish the report record on Hub and check it with `verifyReceipt()`. Then add the report to the archive with `publish()`. It refuses a record that is missing or not final.
7. Run `node src/reconcile.mjs --release REPORT_ID --archive DIR --state FILE`. It lists what is open and who owns it.
8. Keep the new checkpoint outside the archive, in at least two places. One is `policy/trust.json`, merged into `main`.
9. Pack `REPORT_ID.tar.gz` and check it before anyone else sees it: `bash test/official-report.sh REPORT_ID main file:///path/REPORT_ID.tar.gz` must pass. Then publish it as a GitHub release of this repository. It holds two folders: `report`, with the files of the run, `attestation.jsonl`, `scope-receipt.json` and `report-receipt.json`, and the updated `archive`. The release text names the AI review: its scope, revision and result, and that no second person reviewed the report, if so. The verifier does not check that a review took place.
10. Draw the charts. The renderer covers the first two campaigns. For a new campaign, review its words, evidence and signed inputs before generating the charts. Record the manifest digest and the digest of the repeated observations only after full verification. Copy `manifest.json`, `results.json`, `catalog.json`, `cases` and any `evidence` directory to `reports/REPORT_ID/data`, write `review.txt`, run `node src/report-page.mjs reports/REPORT_ID` and add the digest from the report record on Hub to `test/report-page.test.mjs`. The command stops when an input or a result differs from what its text describes. Then check and update the text. The test compares the charts with that digest, but only `test/official-report.sh` checks the digest against Hub. After a review, attach `REPORT_ID.html` to the GitHub release as a separate file.
    Before merging the report pages, add the reviewed public summary to `src/dashboard.mjs` and run `node src/dashboard.mjs && npm test`. Commit the generated README and coverage chart with the pages. Review changes in coverage rules and update the chart labels and notes if needed. Never include a trial or an unpublished report.
11. Start the `Clean machine` workflow with the report ID. It downloads the published file and runs the verifier on it.

Never delete a failed or interrupted run from the archive. GitHub removes workflow files after a time, so copy them to the archive first. If a run stops without a report, keep its files. You can run again under the same scope. To give up the scope, record a cancellation with the reason, which closes it. Reasons for cancellations and withdrawals are public, so check them for private information first.

## AI reviews

Record each AI review with `schema/ai-review.json`: model, version as the provider returned it, scope, revision, date and result. `src/ai-review.mjs` marks it as reported by the team unless someone checked a provider receipt. Suggestions that nobody confirmed are counted apart from findings.

## If a file or key may be compromised

1. Stop publishing and keep all files as they are.
2. Add a withdrawal with the reason. The old report stays visible in the history.
3. Confirm any new publisher through governance. In `policy/trust.json`, end the old publisher's block range and add the new one. Do not delete the old range, because old records still need it.
4. Publish a corrected report that names the one it replaces.

## Restoring the archive

`restore()` in `src/archive.mjs` rebuilds the archive from several copies. It uses the longest history that matches the checkpoint, so a later withdrawal is kept, and takes each file from the first copy where its digest is right. It stops when no checkpoint is given or when the copies disagree.

If `publish()` was killed, `index.lock` can remain in the archive. Remove it only when no publication is running.

## Outside reviews

After checking a review with its publisher, add `{ "recordDigest": "…" }` to `confirmedReviews` in `policy/trust.json`. It is the digest of the whole review record in canonical JSON. Any later change to its scope, versions or findings needs a new confirmation.
