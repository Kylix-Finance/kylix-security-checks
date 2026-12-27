# Which browser build am I getting?

Copy the public Kylix Hub app URL from your browser. In the repository root, replace the quoted text below with that URL and run the command with Node 22.22.3. No account, wallet, key or package installation is needed.

```sh
npm run sec-22 -- "paste the public Hub app URL here"
```

The command checks the origin against its recorded SHA-256 fingerprint, drops the path and query, and requests the main WebAssembly file without following redirects. It never executes that file. A different file fails the comparison. A routine release can also cause a mismatch, so check the release date before drawing conclusions.

## How the comparison works

On 27 December 2026 the operator compared the running server executable and all 50 packaged files with a release archive reviewed by Codex. The browser build included history charts. An older package had the same source revision and a different browser file. Checking only the source revision would miss that difference.

The [record](record.json) contains the source revision, the browser revision marker and SHA-256 fingerprints. The operator compared the checked-out Rust dependency lock with the one committed at that revision, the archive with the review record, and the server and browser files with the build outputs. The two file-set fingerprints each cover the concatenated lowercase SHA-256 strings of the 50 files in manifest order, without separators.

The command repeats the comparisons between recorded values and checks the browser file it receives now. It must reject eight altered fields and one changed browser file. Look for a final line starting with `PASSED`.

## Limits

Only the main browser file is fetched live. The remaining comparisons depend on the operator's dated observation. This does not independently rebuild private source, authenticate the record, check every file delivered to another browser or verify the current server process. A matching build can still contain mistakes.

This observation is outside the signed report. No human audited the code.
