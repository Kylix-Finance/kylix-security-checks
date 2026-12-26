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
  limitations: ['All cases are models with synthetic inputs.', 'No control has complete evidence.', 'The app build and the off-chain services are not compared.', `Contract values were read at Hub block ${live.block}.`]
})
mkdirSync(join(out, 'cases'), { recursive: true })
for (const [path, bytes] of Object.entries({ ...files, 'manifest.json': manifest })) writeFileSync(join(out, path), bytes, { flag: 'wx' })
console.log(digest(manifest))
process.exitCode = attempts.some(a => a.result === 'failed') ? 1 : 0
