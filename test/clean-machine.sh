#!/usr/bin/env bash
# Repeats the public checks on a computer that has nothing from Kylix.
# Needs git, npm, Node 22 and internet. Uses no account, key or wallet.
set -euo pipefail
# Start again with only these settings, so no saved login or option is used.
if [ -z "${CLEAN_MACHINE:-}" ]; then
  exec env -i CLEAN_MACHINE=1 PATH="$PATH" HUB_ETH_RPC="${HUB_ETH_RPC:-}" bash "$0" "$@"
fi
repo=https://github.com/Kylix-Finance/kylix-security-checks.git
revision=${1:-main}
eth_rpc=${HUB_ETH_RPC:-https://eth-rpc.polkadot.io}
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
mkdir "$work/home"
export HOME="$work/home" GIT_CONFIG_NOSYSTEM=1 GIT_TERMINAL_PROMPT=0 NPM_CONFIG_GLOBALCONFIG="$work/npmrc"

echo "1. Download the public repository without an account"
git init -q "$work/security"
cd "$work/security"
git fetch -q --depth 1 "$repo" "$revision"
git checkout -q FETCH_HEAD
source=$(git rev-parse HEAD)
echo "   revision $source"
npm ci --ignore-scripts --silent

echo "2. Run the tests"
node --test test/*.test.mjs

echo "3. Make a trial report. It is not an official report"
scope=$(node -p 'require("crypto").createHash("sha256").update(require("fs").readFileSync("catalog/hub.json")).digest("hex")')
node src/assess.mjs --out "$work/report" --report HUB-R9999 --sequence 1 --scope "$scope" --run trial --revision "$source" --eth-rpc "$eth_rpc"

echo "4. Repeat the scenarios and compare the report with Hub"
check=(--eth-rpc "$eth_rpc" --replay --require integrity,reproducibility,code,configuration,freshness)
node src/verify.mjs --release "$work/report" "${check[@]}"

echo "5. Change one result. The verifier must refuse the report"
node -e 'const f=process.argv[1],fs=require("fs"),a=fs.readFileSync(f,"utf8"),b=a.replace("\"result\":\"passed\"","\"result\":\"failed\"");if(a===b)throw Error("Nothing was changed");fs.writeFileSync(f,b)' "$work/report/results.json"
code=0
node src/verify.mjs --release "$work/report" --require integrity --json > "$work/refused.json" || code=$?
cat "$work/refused.json"
if [ "$code" -ne 1 ]; then echo "The changed report gave exit code $code, expected 1"; exit 1; fi
node -e 'const i=JSON.parse(require("fs").readFileSync(process.argv[1])).dimensions.integrity;if(i.status!=="mismatch"||i.source!=="results.json"||i.reason!=="The file differs from the manifest")throw Error("Refused for another reason")' "$work/refused.json"

echo "PASSED at revision $source. No official report, attestation or Hub record was checked."
