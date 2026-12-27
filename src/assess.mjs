import { addProofs, browserComponent, firstManifest, runProofs, second } from './proof-run.mjs'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { canonical, digest, parseStrict } from './canonical.mjs'
import { deploymentFrom } from './deployment.mjs'
import { buildManifest } from './manifest.mjs'
import { publicAttempts, replay } from './replay.mjs'
import { rpcSource } from './rpc.mjs'

// Runs the public cases itself. It accepts no results from outside.
const { values: o } = parseArgs({ options: { out: { type: 'string' }, report: { type: 'string' }, sequence: { type: 'string' }, previous: { type: 'string' }, run: { type: 'string' }, revision: { type: 'string' }, scope: { type: 'string' }, 'eth-rpc': { type: 'string' } } })
for (const name of ['out', 'report', 'sequence', 'run', 'revision', 'eth-rpc']) if (!o[name]) throw new Error(`--${name} is required`)
const root = new URL('../', import.meta.url), out = resolve(o.out)
if (existsSync(out)) throw new Error('The output folder already exists')

const catalogBytes = readFileSync(new URL('catalog/hub.json', root)), catalog = parseStrict(catalogBytes)
if (o.scope && o.scope !== digest(catalogBytes)) throw new Error('The scope published on Hub differs from this catalog')
if (catalog.campaignId !== second || catalog.expiry.approval !== 'approved') throw new Error('An approved second campaign is required')
if (o.report !== 'HUB-R9999' && (o.report !== 'HUB-R0002' || o.sequence !== '2' || o.previous !== firstManifest || !o.scope)) {
  throw new Error('HUB-R0002 needs the signed scope and the previous HUB-R0001 manifest')
}
const policy = parseStrict(readFileSync(new URL('policy/hub-deployment.json', root)))
// The run reads its own start and end block. Nobody types them in.
const live = await deploymentFrom(o['eth-rpc'], policy)
const missing = Object.entries(live.components).filter(([, c]) => c.value === null).map(([name]) => name)
if (missing.length) throw new Error(`Could not read from Hub: ${missing.join(', ')}`)

// The second word of the limits is the borrow cap.
const borrowCap = BigInt(`0x${live.components['usdc-limits'].value.slice(66, 130)}`)
// Hub's own version at the same block. It comes from another RPC, because the Ethereum one does not give it.
const hub = rpcSource('https://polkadot-asset-hub-rpc.polkadot.io')
const blockHash = await hub('chain_getBlockHash', [live.block])
if (typeof blockHash !== 'string' || !/^0x[0-9a-f]{64}$/.test(blockHash)) throw new Error('Could not find the Hub block')
const { specName, specVersion } = await hub('state_getRuntimeVersion', [blockHash])
if (specName !== 'statemint' || !Number.isSafeInteger(specVersion)) throw new Error('Could not read the Hub version')
const kinds = JSON.stringify(policy).match(/"kind":"(code|storage|call)"/g), reads = kind => kinds.filter(k => k.includes(`"${kind}"`)).length
if (kinds.length !== Object.keys(live.components).length) throw new Error('The list of contract values changed')
const limitations = [
  'A pass applies only to the examples in this report. Six models use synthetic inputs. Local contract tests use Hub code with invented positions, active pools and open caps.',
  'There is no live loan, repayment or interest observation in this report. The USDC deposit and withdrawal used no collateralized loan. The recorded upgrade involved empty pools.',
  'Two native providers confirm historical transaction inclusion. The contract state comparisons use one Ethereum RPC. These observations cannot establish every balance or action.',
  'No human has audited the contract code.',
  borrowCap === 0n ? `USDC borrowing was closed at Hub block ${live.block}.` : `The USDC borrowing limit at Hub block ${live.block} was ${borrowCap} units of 0.000001 USDC.`,
  'In the cases, "allowed" means that the price rule permits the action. Other limits can still refuse it.',
  'In one synthetic case the price falls 40% in one hour, liquidation is down for 60 minutes and lenders lose 18,888 of 200,000. It assumes no buffer, no reserves, payments rounded up to whole units and a second liquidator at minute 61. Real losses could be larger.',
  'In the same case with outages of 0, 5, 15 and 30 minutes no loss is shown, because 16,250 of unpaid debt counts as recoverable.',
  'The browser file was fetched again. Other build comparisons rely on an operator record. Four isolated browser recovery examples cannot establish recovery of all services.',
  'The eight recorded approval plans are from the earlier app revision 1c7f53b5. The operator observations predate this run. This assessment repeats the comparisons and does not independently rebuild the app or repeat an outage.',
  `Hub ran version ${specVersion} at that block. The verifier does not check whether it has changed since.`,
  `The release snapshot compares ${kinds.length} contract values, from one RPC at Hub block ${live.block}: ${reads('code')} code hashes, ${reads('storage')} stored proxy address and ${reads('call')} results of read functions or parts of them. The verifier counts the code of the two price sources as configuration, not as code.`
]

const time = ms => new Date(ms).toISOString().replace(/\.\d+Z$/, 'Z')
const started = Date.now()
const { attempts, outputs } = publicAttempts(catalog, replay(root).attempts, time(started))
const data = runProofs(catalog)
addProofs(catalog, data, attempts, outputs)
// Local checks sample finalized state during the run. Refuse a different
// deployment at the end. This does not assert continuous monitoring.
const after = await deploymentFrom(o['eth-rpc'], policy)
if (after.block < live.block || canonical(after.components) !== canonical(live.components)) throw new Error('The release snapshot changed during assessment')
const finished = Date.now()
for (const a of attempts) if (a.evidenceKind !== 'model') a.observedAt = time(finished)
// The newest block, not only the newest final one, so no earlier record can pass as published after the run.
const endBlock = Number(await rpcSource(o['eth-rpc'])('eth_blockNumber'))
const files = {
  'catalog.json': catalogBytes,
  'results.json': Buffer.from(canonical({ schemaVersion: 1, campaignId: catalog.campaignId, catalogDigest: digest(catalogBytes), attempts })),
  ...outputs
}
const manifest = buildManifest({
  files, reportId: o.report, sequence: Number(o.sequence), previousManifestDigest: o.previous ?? null, run: { startBlock: live.block, endBlock },
  sourceRevision: o.revision, runIds: [o.run], observedAt: time(finished), validUntil: time(started + catalog.expiry.maxAgeDays * 86400000),
  release: [...Object.entries(live.components).map(([component, c]) => ({ component, category: c.category, value: c.value })), browserComponent],
  limitations
})
mkdirSync(join(out, 'cases'), { recursive: true })
mkdirSync(join(out, 'evidence'))
for (const [path, bytes] of Object.entries({ ...files, 'manifest.json': manifest })) writeFileSync(join(out, path), bytes, { flag: 'wx' })
console.log(digest(manifest))
process.exitCode = attempts.some(a => a.result === 'failed') ? 1 : 0
