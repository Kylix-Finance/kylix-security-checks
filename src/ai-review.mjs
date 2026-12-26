import { canonical, digest } from './canonical.mjs'
import { checkPublicText } from './public-text.mjs'
import { checkSchema } from './schema.mjs'

// `required` lists the review scopes that the approved release policy asks for.
// `verified` lists the digests of whole records whose provider receipt someone checked elsewhere.
// AI suggestions that nobody confirmed are shown apart and never become findings.
export function aiReviews(records, { revision, policyDigest, required, verified = [] }) {
  const seen = new Set()
  const reviews = records.map(r => {
    checkSchema('ai-review', r)
    checkPublicText(r)
    if (seen.has(r.runId)) throw new Error(`Run ${r.runId} is listed twice`)
    seen.add(r.runId)
    const applies = r.revision === revision && r.policyDigest === policyDigest
    return { runId: r.runId, family: r.family, version: r.version ?? 'not reported', scope: r.scope, applies, disposition: r.disposition, reviewedAt: r.reviewedAt, evidence: r.provider && verified.includes(digest(canonical(r))) ? 'provider-verified' : 'team-reported', unconfirmed: r.unconfirmed }
  })
  // One run answers for one scope. The latest date decides, whatever the order of the list, and all runs of that date must agree.
  const missing = required.filter(scope => {
    const own = reviews.filter(r => r.applies && r.scope === scope)
    const last = own.map(r => r.reviewedAt).sort().at(-1)
    return !own.length || own.some(r => r.reviewedAt === last && r.disposition !== 'accepted')
  })
  return { reviews, missing, unconfirmed: reviews.reduce((n, r) => n + r.unconfirmed, 0) }
}
