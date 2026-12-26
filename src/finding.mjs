import { checkPublicText } from './public-text.mjs'
import { checkSchema } from './schema.mjs'

// `evidence` is the set of file digests the caller has actually read and hashed.
export function checkFinding(finding, evidence = new Set()) {
  checkSchema('finding', finding)
  checkPublicText(finding)
  const { status, before, after, deployment, acceptance, fixedRevision } = finding
  if (status === 'accepted-risk' ? !acceptance : acceptance) throw new Error('Acceptance details belong only to an accepted risk')
  if (before && (before.result !== 'failed' || before.revision !== finding.affectedRevision)) throw new Error('The first run must fail on the affected revision')
  const fixed = ['fixed-awaiting-verification', 'release-verified'].includes(status)
  if (fixed) {
    if (!before || !after || !fixedRevision) throw new Error('A corrected finding needs a failing run, a passing run and the fixed revision')
    if (after.result !== 'passed' || after.revision !== fixedRevision || fixedRevision === finding.affectedRevision) throw new Error('The second run must pass on the fixed revision')
    for (const key of ['caseDigest', 'inputDigest', 'seed', 'expected']) {
      if (before[key] !== after[key]) throw new Error(`Both runs must use the same ${key}`)
    }
  }
  if (status === 'release-verified') {
    if (!deployment || deployment.revision !== fixedRevision || !finding.reviews.length) throw new Error('A resolved finding needs reviewed release evidence for the fixed revision')
    const cited = [before.outputDigest, after.outputDigest, deployment.evidenceDigest, deployment.integratedRerunDigest]
    if (new Set(cited).size !== cited.length || cited.some(d => !evidence.has(d))) throw new Error('A resolved finding must cite four different evidence files that are present')
  } else if (deployment) throw new Error('Release evidence belongs only to a release-verified finding')
  return { id: finding.id, status, harnessChanged: Boolean(before && after && before.harnessDigest !== after.harnessDigest) }
}
