import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { digest, parseStrict } from './canonical.mjs'
import { checkReport, checkManifest } from './manifest.mjs'
import { preserve } from './third.mjs'

// Fill only after independent verification of the signed manifest and review.
const reviewed = null
const escape = value => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')

export function chart(controls) {
  const colors = { pending: '#45566c', partial: '#99500b', failed: '#aa2534', passed: '#13664e' }
  const cells = controls.map(({ id, state }, i) => {
    assert.ok(Object.hasOwn(colors, state))
    return `<g transform="translate(${i%4*170} ${Math.floor(i/4)*54})"><rect width="164" height="48" rx="4" fill="${colors[state]}"/><text x="82" y="30">${escape(id)} · ${state}</text></g>`
  })
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 680 324" role="img" aria-label="Control outcomes" font-family="sans-serif" font-size="15" fill="white" text-anchor="middle">${cells.join('')}</svg>`
}

export function thirdPage(dir) {
  const bytes = name => readFileSync(join(dir, 'data', name))
  const file = bytes('manifest.json')
  assert.equal(digest(file), reviewed, 'No matching independently reviewed third manifest')
  const manifest = checkManifest(parseStrict(file), 30)
  assert.equal(manifest.reportId, 'HUB-R0003')
  for (const f of manifest.files) assert.equal(digest(bytes(f.path)), f.sha256)
  const {scope, report} = checkReport(manifest, bytes('catalog.json'), bytes('results.json'))
  preserve(scope)
  assert.equal(scope.expiry.approval, 'approved')
  const rows = scope.controls.map(c => {
    const cases = scope.cases.filter(k => k.controls.includes(c.id))
    const attempts = report.attempts.filter(a => a.controls.includes(c.id))
    assert.ok(cases.every(k => k.reproducibility === 'public' && attempts.some(a => a.caseId === k.id)))
    assert.ok(c.requiredEvidence.every(k => attempts.some(a => a.evidenceKind === k)))
    assert.ok(attempts.every(a => a.result === 'passed' && a.disclosure === 'public'))
    return { id: c.id, state: attempts[0].result, text: c.expectation, cases: cases.map(k => k.id).join(', ') }
  })
  const title = 'HUB-R0003 · Polkadot Hub'
  const note = 'Only the listed examples were checked. They cannot guarantee safety. No human audited the code.'
  const review = readFileSync(join(dir, 'review.txt'), 'utf8').trim()
  assert.ok(review)
  const details = [note, ...manifest.limitations, review, 'Valid at most until ' + manifest.validUntil + '. Reassess on code or configuration changes, incidents and before raising limits.', 'Manifest SHA-256 ' + reviewed]
  const svg = chart(rows)
  return {
    'checks.svg': svg,
    'README.md': '# ' + title + '\n\n![Results](checks.svg)\n\n' + rows.map(r => '- ' + r.id + ' · ' + r.state + ' · ' + r.text + ' ' + r.cases).join('\n') + '\n\n' + details.join('\n\n'),
    'HUB-R0003.html': `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${title}</title><style>body{font:1rem/1.6 system-ui;max-width:48rem;margin:auto;padding:1rem;overflow-wrap:anywhere}</style><h1>${title}</h1>${svg}${rows.map(r => '<h2>' + escape(r.id) + ' · ' + r.state + '</h2><p>' + escape(r.text) + '</p><small>' + escape(r.cases) + '</small>').join('')}${details.map(s => '<p>' + escape(s) + '</p>').join('')}</html>`
  }
}
