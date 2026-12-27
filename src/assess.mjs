import { execFileSync } from 'node:child_process'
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
const policy = parseStrict(readFileSync(new URL('policy/hub-deployment.json', root)))
// The run reads its own start and end block. Nobody types them in.
const live = await deploymentFrom(o['eth-rpc'], policy)
const missing = Object.entries(live.components).filter(([, c]) => c.value === null).map(([name]) => name)
if (missing.length) throw new Error(`Could not read from Hub: ${missing.join(', ')}`)

// The second word of the limits is the borrow cap.
const borrowCap = BigInt(`0x${live.components['usdc-limits'].value.slice(66, 130)}`)
const limitations = [
  'All cases are models with synthetic inputs. They do not run the contracts.',
  'No control has complete evidence.',
  'No human has audited the contract code.',
  borrowCap === 0n ? `USDC borrowing was closed at Hub block ${live.block}.` : `The USDC borrowing limit at Hub block ${live.block} was ${borrowCap} units of 0.000001 USDC.`,
  'In the cases, "allowed" means that the price rule permits the action. Other limits can still refuse it.',
  'In one synthetic case the price falls 40% in one hour, liquidation is down for 60 minutes and lenders lose 18,888 of 200,000. It assumes no buffer, no reserves, payments rounded up to whole units and a second liquidator at minute 61. Real losses could be larger.',
  'In the same case with outages of 0, 5, 15 and 30 minutes no loss is shown, because 16,250 of unpaid debt counts as recoverable.',
  'The app build, the off-chain services and the Hub runtime version are not compared.',
  `Contract values were read from one RPC at Hub block ${live.block}.`
]

const time = ms => new Date(ms).toISOString().replace(/\.\d+Z$/, 'Z')
const started = Date.now()
const { attempts, outputs } = publicAttempts(catalog, replay(root).attempts, time(started))
// The newest block, not only the newest final one, so no earlier record can pass as published after the run.
const endBlock = Number(await rpcSource(o['eth-rpc'])('eth_blockNumber'))
const files = {
  'catalog.json': catalogBytes,
  'results.json': Buffer.from(canonical({ schemaVersion: 1, campaignId: catalog.campaignId, catalogDigest: digest(catalogBytes), attempts })),
  ...outputs
}
const manifest = buildManifest({
  files, reportId: o.report, sequence: Number(o.sequence), previousManifestDigest: o.previous ?? null, run: { startBlock: live.block, endBlock },
  sourceRevision: o.revision, runIds: [o.run], observedAt: time(started), validUntil: time(started + catalog.expiry.maxAgeDays * 86400000),
  release: Object.entries(live.components).map(([component, c]) => ({ component, category: c.category, value: c.value })),
  limitations
})
mkdirSync(join(out, 'cases'), { recursive: true })
for (const [path, bytes] of Object.entries({ ...files, 'manifest.json': manifest })) writeFileSync(join(out, path), bytes, { flag: 'wx' })
console.log(digest(manifest))
process.exitCode = attempts.some(a => a.result === 'failed') ? 1 : 0
