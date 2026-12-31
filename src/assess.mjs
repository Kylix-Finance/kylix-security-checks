import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { fileURLToPath } from 'node:url'
import { addProofs, browserComponent } from './proof-run.mjs'
import { authorize, partialLabel } from './third.mjs'
import { newestBlock, runtimeAt } from './runtime.mjs'
import { changedServices, services } from './services.mjs'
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
authorize(catalog, o)
const trial = o.report === 'HUB-R9999'
const beforeServices = await services()
// Unconfirmed settings are named in the label of the report. Settings that differ from the approved ones stop the run.
if (!trial && beforeServices.differences.length) throw new Error('Service configuration differs from the approved one')
const label = partialLabel(catalog, beforeServices.missing.map(role => 'service-' + role))
const policy = parseStrict(readFileSync(new URL('policy/hub-deployment.json', root)))
// The run reads its own start and end block. Nobody types them in.
const live = await deploymentFrom(o['eth-rpc'], policy)
const missing = Object.entries(live.components).filter(([, c]) => c.value === null).map(([name]) => name)
if (missing.length) throw new Error(`Could not read from Hub: ${missing.join(', ')}`)

// The second word of the limits is the borrow cap.
const borrowCap = BigInt(`0x${live.components['usdc-limits'].value.slice(66, 130)}`)
// Hub's own version at the same block. It comes from another RPC, because the Ethereum one does not give it.
const hub = rpcSource('https://polkadot-asset-hub-rpc.polkadot.io', { attempts: 5 })
const { specName, specVersion } = await runtimeAt(hub, live.block)
if (specName !== 'statemint' || !Number.isSafeInteger(specVersion)) throw new Error('Could not read the Hub version')
const kinds = JSON.stringify(policy).match(/"kind":"(code|storage|call)"/g), reads = kind => kinds.filter(k => k.includes(`"${kind}"`)).length
if (kinds.length !== Object.keys(live.components).length) throw new Error('The list of contract values changed')
const limitations = [
  ...(label ? [label] : []),
  ...(trial ? ['Private trial only. Missing measurements remain unverified.'] : []),
  'A pass applies only to the examples in this report. Six models use synthetic inputs. Local contract tests use Hub code with invented positions, active pools and open caps.',
  ...(['03', '06', '17'].every(n => catalog.cases.some(c => c.id === `HUB-SEC-${n}-HUB` && c.reproducibility !== 'public')) ? ['This report contains no verified finalized loan, repayment or interest observation on Hub.'] : []),
  'The historical USDC deposit and withdrawal used no collateralized loan. For DOT and USDt only one deposit each was checked.' + (catalog.cases.some(c => /^HUB-SEC-21-.*-OUT$/.test(c.id) && c.reproducibility !== 'public') ? ' No withdrawal of DOT or USDt on Hub was checked.' : '') + ' One recorded upgrade involved empty pools. The later one, at Hub block 25073686, involved three pools with small deposits from one account and no loan.',
  'An account can owe only one asset at a time. To check the arithmetic of a write-off, the local rounding test changes a stored setting that the live contract refuses to change.',
  'The rounding test covers the booked amounts. It does not notice a wrong rounding direction in three other contracts, so this report makes no statement about it.',
  'Two native providers confirm historical transaction inclusion. The historical lending state comparisons use one Ethereum RPC. These observations cannot establish every balance or action.',
  'USDC and USDt doubles use finite allowances with a local Core proxy. These examples establish neither live token behavior nor wallet intent. The liquidation example measures a claim, not its later redemption.',
  'The separate local loss test uses 60 price ticks at fixed time, zero reserves, 65 USDC borrowed against 100 USDt and a 40% decline. Outstanding debt can still become a loss.',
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
// Keep the event loop available to retire idle HTTP sockets during lengthy
// local compilation. Only this checkout's fixed collector can supply results.
const { stdout } = await promisify(execFile)(process.execPath, [
  fileURLToPath(new URL('src/repeat-proofs.mjs', root))
], { cwd: root, timeout: 3000000, maxBuffer: 8 * 1024 * 1024 })
const data = new Map(Object.entries(parseStrict(stdout)))
addProofs(catalog, data, attempts, outputs)
// Local checks sample finalized state during the run. Refuse a different
// deployment at the end. This does not assert continuous monitoring.
const after = await deploymentFrom(o['eth-rpc'], policy)
if (after.block < live.block || canonical(after.components) !== canonical(live.components)) throw new Error('The release snapshot changed during assessment')
const endRuntime = await runtimeAt(hub, after.block)
if (endRuntime.specName !== specName || endRuntime.specVersion !== specVersion) throw new Error('Hub runtime changed')
const afterServices = await services()
const seen = ({ observed, ...rest }) => canonical(rest)
if (seen(beforeServices) !== seen(afterServices) || changedServices(beforeServices.observed, afterServices.observed).length) throw new Error('Service observations changed')
const serviceRelease = Object.entries(beforeServices.components).filter(([, c]) => c.value !== null).map(([component,c]) => ({ component,...c }))
const finished = Date.now()
for (const a of attempts) if (a.evidenceKind !== 'model') a.observedAt = time(finished)
// The newest block, not only the newest final one, so no earlier record can pass as published after the run.
const endBlock = await newestBlock(rpcSource(o['eth-rpc']), after.block)
const files = {
  'catalog.json': catalogBytes,
  'results.json': Buffer.from(canonical({ schemaVersion: 1, campaignId: catalog.campaignId, catalogDigest: digest(catalogBytes), attempts })),
  ...outputs
}
const manifest = buildManifest({
  files, reportId: o.report, sequence: Number(o.sequence), previousManifestDigest: o.previous ?? null, run: { startBlock: live.block, endBlock },
  sourceRevision: o.revision, runIds: [o.run], observedAt: time(finished), validUntil: time(started + catalog.expiry.maxAgeDays * 86400000),
  release: [...Object.entries(live.components).map(([component, c]) => ({ component, category: c.category, value: c.value })), browserComponent, ...serviceRelease],
  limitations
})
mkdirSync(join(out, 'cases'), { recursive: true })
mkdirSync(join(out, 'evidence'))
for (const [path, bytes] of Object.entries({ ...files, 'manifest.json': manifest })) writeFileSync(join(out, path), bytes, { flag: 'wx' })
console.log(digest(manifest))
process.exitCode = attempts.some(a => a.result === 'failed') ? 1 : 0
