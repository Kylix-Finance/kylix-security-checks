import { canonical, digest } from './canonical.mjs'
import { checkSchema } from './schema.mjs'

export const entryDigest = entry => digest(canonical(entry))

// Every entry names the digest of the one before it. The trusted head comes from another place.
export function checkHistory(index, trustedHead = null) {
  checkSchema('index', index)
  const scopes = new Map(), reports = new Map(), withdrawn = new Map()
  let previous = null
  index.entries.forEach((e, i) => {
    if (e.sequence !== i + 1) throw new Error(`Entry ${i + 1} has sequence ${e.sequence}`)
    if (e.previous !== previous) throw new Error(`Entry ${e.sequence} does not follow the entry before it`)
    previous = entryDigest(e)
    if (['scope', 'report'].includes(e.kind) !== Boolean(e.artifact)) throw new Error(`Entry ${e.sequence} has the wrong artifact`)
    if (e.kind === 'report' || e.kind === 'withdrawal' ? !e.reportId : e.reportId) throw new Error(`Entry ${e.sequence} has the wrong report`)
    if (['cancellation', 'withdrawal'].includes(e.kind) && !e.reason) throw new Error(`Entry ${e.sequence} needs a reason`)
    if (e.supersedes && (e.kind !== 'report' || !reports.has(e.supersedes))) throw new Error(`Entry ${e.sequence} replaces an unknown report`)
    if (e.kind === 'scope') {
      if (scopes.has(e.campaignId)) throw new Error(`Campaign ${e.campaignId} has two scopes`)
      scopes.set(e.campaignId, 'open')
      return
    }
    if (e.kind === 'withdrawal') {
      if (reports.get(e.reportId) !== e.campaignId || withdrawn.has(e.reportId)) throw new Error(`Entry ${e.sequence} withdraws an unknown report`)
      withdrawn.set(e.reportId, e.reason)
      return
    }
    if (scopes.get(e.campaignId) !== 'open') throw new Error(`Campaign ${e.campaignId} has no open scope`)
    scopes.set(e.campaignId, e.kind === 'report' ? 'reported' : 'cancelled')
    if (e.kind === 'report') {
      if (reports.has(e.reportId)) throw new Error(`Report ${e.reportId} appears twice`)
      reports.set(e.reportId, e.campaignId)
    }
  })
  let freshness = { status: 'unknown', reason: 'No independent checkpoint was given' }
  if (trustedHead) {
    const at = index.entries[trustedHead.sequence - 1]
    if (!at) freshness = { status: 'mismatch', reason: 'This history is older than the checkpoint' }
    else if (entryDigest(at) !== trustedHead.digest) freshness = { status: 'mismatch', reason: 'This history differs from the checkpoint' }
    else freshness = { status: 'match', reason: null }
  }
  const superseded = new Set(index.entries.map(e => e.supersedes).filter(Boolean))
  const current = index.entries.filter(e => e.kind === 'report' && !withdrawn.has(e.reportId) && !superseded.has(e.reportId)).at(-1)?.reportId ?? null
  return {
    head: { sequence: index.entries.length, digest: previous }, freshness, current,
    openCampaigns: [...scopes].filter(([, s]) => s === 'open').map(([id]) => id),
    cancelledCampaigns: [...scopes].filter(([, s]) => s === 'cancelled').map(([id]) => id),
    withdrawn: Object.fromEntries(withdrawn),
    scopes: Object.fromEntries(index.entries.filter(e => e.kind === 'scope').map(e => [e.campaignId, e.artifact])),
    artifacts: Object.fromEntries(index.entries.filter(e => e.kind === 'report').map(e => [e.reportId, e.artifact]))
  }
}

export function append(index, entry) {
  const last = index.entries.at(-1)
  const next = { schemaVersion: 1, entries: [...index.entries, { ...entry, sequence: index.entries.length + 1, previous: last ? entryDigest(last) : null }] }
  checkHistory(next)
  return next
}
