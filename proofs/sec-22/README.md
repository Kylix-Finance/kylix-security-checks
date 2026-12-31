# Which browser build am I getting?

Copy the public Kylix Hub app URL from your browser. In the repository root, replace the quoted text below with that URL and run the command with Node 22.22.3. No account, wallet, key or package installation is needed.

```sh
npm run sec-22 -- "paste the public Hub app URL here"
```

The command checks the origin against its recorded SHA-256 fingerprint, drops the path and query, and requests the main WebAssembly file without following redirects. It never executes that file. A different file fails the comparison. A routine release can also cause a mismatch, so check the release date before drawing conclusions.

## How the comparison works

At 00:48 UTC on 31 December 2026 the operator compared the active server executable and all 49 files in the package manifest with the reviewed release archive for revision `545c70b7`. The operator checked the service configuration, the static directory and the browser file served publicly. The earlier observation for `1c7f53b5` in record.json describes an older release.

The [record](545c70b7.json) contains the source revision, the browser revision marker and SHA-256 fingerprints. The operator compared the checked-out Rust dependency lock with the one committed at that revision, the archive with the review record, and the server and browser files with the build outputs. The two file-set fingerprints each cover the concatenated lowercase SHA-256 strings of the 49 files in manifest order, without separators.

The command repeats the comparisons between recorded values and checks the browser file it receives now. It must reject eight altered fields and one changed browser file. Look for a final line starting with `PASSED`.

## Limits

Only the main browser file is fetched live. The remaining comparisons depend on the operator's dated observation. This does not independently rebuild private source, authenticate the record, check every file delivered to another browser or verify the current server process. A matching build can still contain mistakes.

[HUB-R0003](../../reports/HUB-R0003/README.md) includes this observation. SEC-22 is partial there, because the service settings were not confirmed. No human audited the code.
