#!/usr/bin/env bash
# Downloads one official report and checks it on a computer that has nothing from Kylix.
# Needs git, npm, Node 22, curl, tar, GitHub's gh tool and internet. Uses no account, key or wallet.
set -euo pipefail
# Start again with only these settings, so no saved login or option is used.
if [ -z "${CLEAN_MACHINE:-}" ]; then
  exec env -i CLEAN_MACHINE=1 PATH="$PATH" HUB_RPC="${HUB_RPC:-}" HUB_ETH_RPC="${HUB_ETH_RPC:-}" bash "$0" "$@"
fi
report=${1:-}
[[ "$report" =~ ^HUB-R[0-9]{4}$ ]] || { echo "Usage: bash test/official-report.sh REPORT_ID [REVISION] [FILE_URL]"; exit 2; }
repo=https://github.com/Kylix-Finance/kylix-security-checks
revision=${2:-main}
[[ "$revision" =~ ^[A-Za-z0-9][A-Za-z0-9._/-]*$ ]] || { echo "Invalid revision"; exit 2; }
file=${3:-$repo/releases/download/$report/$report.tar.gz}
[[ "$file" =~ ^(https|file):// ]] || { echo "The file must be an https or file address"; exit 2; }
rpc=${HUB_RPC:-https://asset-hub-polkadot-rpc.n.dwellir.com}
eth_rpc=${HUB_ETH_RPC:-https://eth-rpc.polkadot.io}
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
mkdir "$work/home" "$work/files"
export HOME="$work/home" GIT_CONFIG_NOSYSTEM=1 GIT_TERMINAL_PROMPT=0 NPM_CONFIG_GLOBALCONFIG="$work/npmrc"
limit=50000000

echo "1. Download the public repository and the report without an account"
git init -q "$work/security"
cd "$work/security"
git fetch -q --depth 1 "$repo.git" "$revision"
git checkout -q FETCH_HEAD
echo "   revision $(git rev-parse HEAD)"
npm ci --ignore-scripts --silent
curl -fsSL --max-filesize "$limit" -o "$work/report.tar.gz" -- "$file"
echo "   file $(sha256sum "$work/report.tar.gz" | cut -d' ' -f1)"

# Look before unpacking: a limited size, and only plain files and folders with simple names.
gzip -t "$work/report.tar.gz" 2>/dev/null || { echo "The report file is damaged"; exit 1; }
gzip -dc "$work/report.tar.gz" 2>/dev/null | head -c $((limit + 1)) > "$work/report.tar" || true
if [ "$(stat -c %s "$work/report.tar")" -gt "$limit" ]; then echo "The report is too large"; exit 1; fi
tar -tvf "$work/report.tar" > "$work/types"
tar -tf "$work/report.tar" > "$work/names"
if grep -qv '^[-d]' "$work/types" || grep -qvE '^(report|archive)/([A-Za-z0-9_-][A-Za-z0-9._-]*/?)*$' "$work/names" || [ -n "$(sort "$work/names" | uniq -d)" ] || [ "$(wc -l < "$work/names")" -gt 1000 ]; then echo "The report holds an unexpected file"; exit 1; fi
tar -xf "$work/report.tar" -C "$work/files" --no-same-owner --no-same-permissions
# A file with holes can be larger than the archive it came from.
if [ "$(du -sb "$work/files" | cut -f1)" -gt "$((limit * 2))" ]; then echo "The report is too large"; exit 1; fi

echo "2. Check the files, the attestation, both Hub records, the results, the live contracts and the history"
node src/verify.mjs --release "$work/files/report" --rpc "$rpc" --eth-rpc "$eth_rpc" --replay --archive "$work/files/archive"

echo "3. Change the report ID. The verifier must refuse the attestation and the Hub record"
node -e 'const fs=require("fs"),[f,id]=process.argv.slice(1),a=fs.readFileSync(f,"utf8"),m=JSON.parse(a);if(m.reportId!==id)throw Error(`The file holds ${m.reportId}`);const b=a.replace(`"reportId":"${id}"`,`"reportId":"${id==="HUB-R0000"?"HUB-R9999":"HUB-R0000"}"`);if(a===b)throw Error("Nothing was changed");fs.writeFileSync(f,b)' "$work/files/report/manifest.json" "$report"
code=0
node src/verify.mjs --release "$work/files/report" --rpc "$rpc" --require provenance,release --json > "$work/refused.json" || code=$?
if [ "$code" -ne 1 ]; then echo "The changed report gave exit code $code, expected 1"; exit 1; fi
node -e 'const d=JSON.parse(require("fs").readFileSync(process.argv[1])).dimensions;if(d.provenance.status!=="mismatch"||d.release.status!=="mismatch"||d.release.reason!=="The record has another digest")throw Error(`Refused for another reason: ${JSON.stringify([d.provenance,d.release])}`)' "$work/refused.json"

echo "PASSED for $report. Kylix wrote this check. It is not an outside review, and it does not show that a review took place."
