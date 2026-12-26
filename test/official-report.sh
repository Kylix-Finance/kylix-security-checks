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
file=${3:-$repo/releases/download/$report/$report.tar.gz}
rpc=${HUB_RPC:-https://asset-hub-polkadot-rpc.n.dwellir.com}
eth_rpc=${HUB_ETH_RPC:-https://eth-rpc.polkadot.io}
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
mkdir "$work/home" "$work/files"
export HOME="$work/home" GIT_CONFIG_NOSYSTEM=1 GIT_TERMINAL_PROMPT=0 NPM_CONFIG_GLOBALCONFIG="$work/npmrc"

echo "1. Download the public repository and the report without an account"
git init -q "$work/security"
cd "$work/security"
git fetch -q --depth 1 "$repo.git" "$revision"
git checkout -q FETCH_HEAD
echo "   revision $(git rev-parse HEAD)"
npm ci --ignore-scripts --silent
curl -fsSL --max-filesize 50000000 -o "$work/report.tar.gz" "$file"
echo "   file $(sha256sum "$work/report.tar.gz" | cut -d' ' -f1)"
tar -xzf "$work/report.tar.gz" -C "$work/files" --no-same-owner --no-same-permissions report archive

echo "2. Check the files, the attestation, both Hub records, the results, the live contracts and the history"
node src/verify.mjs --release "$work/files/report" --rpc "$rpc" --eth-rpc "$eth_rpc" --replay --archive "$work/files/archive"
node -e 'const id=JSON.parse(require("fs").readFileSync(process.argv[1])).reportId;if(id!==process.argv[2])throw Error(`The file holds ${id}`)' "$work/files/report/manifest.json" "$report"

echo "3. Change the report. The verifier must refuse its attestation and its Hub record"
sed -i "s/$report/HUB-R9998/" "$work/files/report/manifest.json"
code=0
node src/verify.mjs --release "$work/files/report" --rpc "$rpc" --require provenance,release --json > "$work/refused.json" || code=$?
if [ "$code" -ne 1 ]; then echo "The changed report gave exit code $code, expected 1"; exit 1; fi
node -e 'const d=JSON.parse(require("fs").readFileSync(process.argv[1])).dimensions;for(const n of ["provenance","release"])if(d[n].status!=="mismatch")throw Error(`${n} was not refused: ${d[n].reason}`)' "$work/refused.json"

echo "PASSED for $report. Kylix wrote this check. It is not an outside review."
