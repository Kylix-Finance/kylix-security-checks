import { canonical, digest } from './canonical.mjs'
import { checkSchema } from './schema.mjs'

export const NO_REVIEW = 'No independent audit report published for this release.'

// A review counts only for the exact code it covered, and only after the reviewer confirmed it.
// `confirmed` comes from policy/trust.json. A review record cannot confirm itself.
// Each entry names the digest of the whole record, so its scope and versions cannot change later.
export function reviewStatus(reviews, live, confirmed) {
  if (!Array.isArray(confirmed)) throw new Error('Give the confirmed reviews from policy/trust.json')
  const accepted = [], notes = []
  for (const r of reviews) {
    checkSchema('external-review', r)
    if (r.finishedAt < r.startedAt) throw new Error('The review ends before it starts')
    if (!r.publisherCheck || !confirmed.some(c => c.recordDigest === digest(canonical(r)))) { notes.push(`${r.reviewer}: not confirmed by the reviewer`); continue }
    const states = r.components.map(({ component, value }) => {
      const now = live?.components[component]?.value ?? null
      return now === null ? 'unknown' : now === value ? 'match' : 'changed'
    })
    const applies = states.includes('changed') ? 'older-deployment' : states.includes('unknown') ? 'unknown' : 'current'
    accepted.push({ reviewer: r.reviewer, applies, controls: [...r.controls].sort(), exclusions: r.exclusions, openFindings: r.openFindings, finishedAt: r.finishedAt })
  }
  const current = accepted.filter(r => r.applies === 'current')
  const covered = [...new Set(current.flatMap(r => r.controls))].sort()
  return { statement: current.length ? `Independent review covers ${covered.length} of 24 controls for this release.` : NO_REVIEW, covered, reviews: accepted, notes }
}

export function bountyStatus(b) {
  const needed = ['fundedAmount', 'triageOwner', 'eligibility', 'scope', 'disclosure', 'payout']
  const missing = needed.filter(k => !b?.[k])
  return missing.length ? { open: false, statement: 'No bug bounty is open.', missing } : { open: true, statement: `Bug bounty open, funded with ${b.fundedAmount}.`, missing }
}
