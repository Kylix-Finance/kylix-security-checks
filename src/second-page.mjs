import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { canonical, digest, parseStrict } from './canonical.mjs'
import { validateCoverage } from './catalog.mjs'
import { checkReport } from './manifest.mjs'
import { firstManifest, sameProofs, second } from './proof-run.mjs'

// Updated only after the separate CLI verification of the signed archive.
// The renderer checks an already verified observation set. It cannot sign,
// authenticate the workflow or independently repeat a release.
const reviewedManifest = 'ecbe5ab4d25a3da630b9e31bf8c5fb70f82a3e4751405f3f25f13ac6b79565b1'
const reviewedObservations = '2171845fc9ebd33b4185d91102c30042100520e1349c356f85d0f7b5fde0d95d'
const must = (ok, what) => { if (!ok) throw new Error('Review the second report again: ' + what) }
const esc = s => String(s).replace(/[&<>"']/g, ch => '&#' + ch.charCodeAt(0) + ';')
const label = { passed: 'Passed in scope', partial: 'Partial', pending: 'Pending' }
const topic = [
  'Price agreement', 'Missing prices', 'Borrowing limits', 'Withdrawals', 'Deposit shares',
  'Repayment and refunds', 'Liquidation', 'External transfers', 'Rounding', 'Administration',
  'Upgrades', 'Token allowances', 'Wallet confirmation', 'Signatures', 'Rewards', 'Staking',
  'Interest', 'Governance', 'Service recovery', 'Losses', 'Token movements', 'Serving build',
  'Other accounts', 'Emergency restrictions'
]
const limits = [
  'A price model alone cannot show whether Hub prices match an independent source.',
  'Models illustrate an outage. Contract behavior and service recovery still need checking.',
  'The borrowing limit held locally. A finalized loan on Hub still needs verification.',
  'The USDC withdrawal involved no debt. A separate local test checked the collateral limit.',
  'Local deposits credited the expected shares for three assets. The Hub deposit used 0.1 USDC.',
  'The borrower paid only the amount owed in local examples. A live repayment still needs checking.',
  'A local example still needs to compare debt reduction and collateral moved in a liquidation.',
  'Accounting after a rejected external transfer still needs a local test.',
  'Local tests checked rounding and accounted for remainders across 256 sample histories.',
  'Recorded roles and one completed operation matched expectations. A local test checked a change to limits.',
  'Three pools were empty during the recorded upgrade. Only the local upgrade included a loan.',
  'One USDC allowance returned to zero. Eight saved plans cannot establish current wallet behavior.',
  'We still need to compare what the user confirmed with the wallet call and the finalized transaction.',
  'The account, expiry and single use of a signed authorization still need a local test.',
  'Reward entitlements and actual claims still need local tests and finalized receipts.',
  'Staking balances and borrower benefits still need local tests and finalized receipts.',
  'A local loan followed the expected interest calculation. A live loan still needs checking.',
  'Votes and execution authority still need local tests and finalized receipts.',
  'Four isolated browser checks used saved replies. Recovery across all services remains unmeasured.',
  'The models show how shortfalls affect lenders. The implementation still needs checking.',
  'Two recorded USDC movements matched balances. Local accounting tests across assets remain open.',
  'The main browser file matched the build. Other comparisons rely on dated operator records.',
  'A local test still needs to check that unrelated accounts keep their balances and permissions.',
  'Two Hub changes restored normal operation. Locally, repayment worked in a risk pause and stopped in a full halt.'
]
export function secondFacts(dir, bytes, manifest) {
  must(digest(bytes) === reviewedManifest, 'manifest')
  must(manifest.campaignId === second && manifest.previousManifestDigest === firstManifest && manifest.sequence === 2, 'history')
  const file = path => readFileSync(join(dir, 'data', path))
  const { scope, report } = checkReport(manifest, file('catalog.json'), file('results.json'))
  const files = new Map(manifest.files.map(f => [f.path, file(f.path)]))
  const outputs = new Map()
  for (const a of report.attempts) {
    if (a.evidenceKind === 'model' || a.result === 'pending') continue
    outputs.set(a.caseId, parseStrict(file('evidence/' + a.caseId + '.json')).observed)
  }
  must(digest(canonical(Object.fromEntries(outputs))) === reviewedObservations, 'independently repeated observations')
  const verified = sameProofs(scope, outputs, report.attempts, files)
  must(verified?.length === 18, 'proof files')
  const coverage = validateCoverage(scope, report, {
    catalogDigest: manifest.catalogDigest, attempts: manifest.attempts.count, attemptsDigest: manifest.attempts.digest, verified
  })
  const rows = coverage.controls.map((c, i) => {
    must(c.id === 'SEC-' + String(i + 1).padStart(2, '0') && label[c.state], c.id)
    return { ...c, subject: topic[i], label: label[c.state], limit: limits[i] }
  })
  const count = coverage.counts.controlStates
  const cases = coverage.counts.cases
  must(rows.length === 24 && cases.passed === 24 && cases.pending === 1 && report.attempts.length === 25, 'case counts')
  const summary = Object.keys(label).map(key => ({ key, name: label[key], n: count[key], ids: rows.filter(c => c.state === key).map(c => c.id.slice(4)) }))
  const recorded = new Set(manifest.release.map(c => c.category))
  const missing = scope.controls.filter(c => c.dependencies.some(k => !recorded.has(k)))
  must(missing.every(c => c.dependencies.filter(k => !recorded.has(k)).join() === 'service-configuration'), 'missing settings')
  const limitsNote = 'The report did not measure the service settings used by checks ' + missing.map(c => c.id.slice(4)).join(', ') + '. The build result covers the recorded comparison only.'
  return { summary, rows, count, limitsNote }
}

export const secondIntro = 'A pass covers only the examples tested. A partial check has some eligible evidence but still needs another kind of evidence or a case to be completed. A pending check has no verified evidence of a required kind.'
export const secondReview = 'Kylix chose and ran these checks. No human audited the code. You could lose some or all of your deposit.'
export const secondDescription = 'These models use invented amounts. They show possible outcomes and cannot predict how likely a loss is.'
export const secondCounts = d => d.second.summary.map(s => s.n + ' ' + s.name.toLowerCase()).join(', ') + '.'
export const secondCases = 'Of 25 cases, 24 gave the expected result. Full service recovery remains unmeasured. Several cases can contribute to one check.'
export const secondTitle = 'Evidence for 24 lending and app checks'
export function secondGrid(d) {
  return '<div class="overview">' + d.second.summary.map(s => '<div class="tile ' + s.key + '"><strong>' + s.n + '</strong><b>' + s.name + '</b><span>Checks ' + s.ids.join(', ') + '</span></div>').join('') + '</div>'
}
export function secondRows(d) {
  return '<div class="band line"><h2>All 24 checks</h2><p>' + secondIntro + '</p><p>' + secondCases + '</p><p>' + esc(d.second.limitsNote) + '</p><div class="records">' + d.second.rows.map(r =>
    '<section><h3>' + r.id.slice(4) + ' · ' + esc(r.subject) + '</h3><b class="badge ' + r.state + '">' + r.label + '</b><p>' + esc(r.limit) + '</p></section>'
  ).join('') + '</div></div>'
}
export function secondTable(d) {
  return ['## All 24 checks', '', d.second.limitsNote, '', '| Check | Evidence | Scope and limits |', '| --- | --- | --- |',
    ...d.second.rows.map(r => {
      const id = r.id.toLowerCase()
      const name = r.id + ' · ' + r.subject
      const link = r.cases.some(c => c.startsWith('HUB-SEC-')) ? '[' + name + '](../../proofs/' + id + '/README.md)' : name
      return '| ' + link + ' | ' + r.label + ' | ' + r.limit + ' |'
    }), '', '## Six calculated examples', '', secondDescription, '', ''].join('\n')
}
export const secondStyle = `
main .top p{overflow-wrap:anywhere}
.issue{font-size:14px;font-weight:700;letter-spacing:.06em;margin:0 0 12px}
.overview,.records{display:grid;gap:14px}
.overview{grid-template-columns:repeat(3,minmax(0,1fr));margin-top:26px}
.passed{--tone:#087258}.partial{--tone:#975409}.pending{--tone:#52617a}
@media(prefers-color-scheme:dark){.passed{--tone:#76e8c9}.partial{--tone:#ffca79}.pending{--tone:#c8d6e9}}
.tile{background:var(--bg);border-top:5px solid var(--tone);border-radius:8px;padding:18px 22px}
.tile strong,.tile b,.tile span{display:block}.tile strong{font-size:42px;line-height:1.15;color:var(--tone)}
.tile b{font-size:20px}.tile span{color:var(--soft);font-size:14px;margin-top:10px}
.records{grid-template-columns:repeat(2,minmax(0,1fr));margin-top:20px;column-gap:36px}
.records section{border-top:1px solid var(--edge);padding:18px 0 0;break-inside:avoid}
.badge{display:inline-block;color:var(--tone);font-size:14px;margin-top:6px}
@media(max-width:740px){.overview,.records{grid-template-columns:1fr}.tile{padding:12px 18px}.tile strong{font-size:30px;float:right}.tile span{margin-top:4px}}
`
export function secondGraphic(d) {
  const colors = ['#087258','#975409','#52617a']
  const rows = d.second.summary.map((s, i) => {
    const y = i * 87
    return '<g transform="translate(20,' + (y + 18) + ')"><rect width="72" height="67" rx="7" fill="' + colors[i] + '"/><text x="36" y="45" fill="white" font-size="34" text-anchor="middle" font-weight="700">' + s.n + '</text><text x="95" y="25" font-size="23" font-weight="600">' + s.name + '</text><text x="95" y="54" font-size="19">Checks ' + s.ids.join(', ') + '</text></g>'
  })
  return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 680 277" role="img" aria-label="' + secondCounts(d) + '" font-family="system-ui,sans-serif" fill="#10223a"><rect width="680" height="277" fill="white"/>' + rows.join('') + '</svg>\n'
}
