import assert from 'node:assert/strict'
import { cpSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { digest } from '../src/canonical.mjs'
import { facts, render } from '../src/report-page.mjs'
import { thirdFacts } from '../src/third-page.mjs'

const reports = new URL('../reports/', import.meta.url).pathname
// The digests signed on Hub. They keep the copy in this repository honest.
const signed = {
  'HUB-R0001': '63968178b5ed9826a34f9e50eb3bbe2ff573d9c90cf51360ee76fc7482685c26',
  'HUB-R0002': 'ecbe5ab4d25a3da630b9e31bf8c5fb70f82a3e4751405f3f25f13ac6b79565b1',
  'HUB-R0003': '3a54701cae41e09700293252086cd22b3b248e789ab3550eebda4d30c7c77e37'
}

test('every published chart is drawn from the signed report', () => {
  assert.deepEqual(readdirSync(reports).sort(), Object.keys(signed))
  for (const [id, expected] of Object.entries(signed)) {
    const dir = join(reports, id), files = render(dir)
    assert.equal(digest(readFileSync(join(dir, 'data/manifest.json'))), expected)
    for (const [name, text] of Object.entries(files)) assert.equal(readFileSync(join(dir, name), 'utf8'), text, `${id}/${name} is out of date: run node src/report-page.mjs reports/${id}`)
    assert.doesNotMatch(files[`${id}.html`], /<script|<link|src=|url\(|light-dark/, 'the page must work offline')
  }
})

test('a changed result is refused', () => {
  const dir = mkdtempSync(join(tmpdir(), 'kylix-page-'))
  try {
    cpSync(join(reports, 'HUB-R0001'), dir, { recursive: true })
    const file = join(dir, 'data/cases/HUB-SETTLEMENT-DELAY.json')
    writeFileSync(file, readFileSync(file, 'utf8').replaceAll('18888', '18887'))
    assert.throws(() => render(dir), /differs from the manifest/)
  } finally { rmSync(dir, { recursive: true }) }
})

test('the second report separates individual cases and control coverage', () => {
  const dir = join(reports, 'HUB-R0002')
  const d = facts(dir)
  assert.equal(d.cases, 6)
  assert.deepEqual(d.second.summary.map(s => [s.key, s.n, ...s.ids]), [
    ['passed', 7, '04', '05', '09', '10', '11', '22', '24'],
    ['partial', 8, '02', '03', '06', '12', '17', '19', '20', '21'],
    ['pending', 9, '01', '07', '08', '13', '14', '15', '16', '18', '23']
  ])
  const page = render(dir)
  for (const name of ['HUB-R0002.html', 'README.md']) {
    assert.match(page[name], /Of 25 cases, 24 gave the expected result/)
    assert.match(page[name], /No human audited the code/)
    assert.match(page[name], /Full service recovery remains unmeasured/)
    assert.match(page[name], /service settings used by checks 02, 15, 16, 19, 22/)
    assert.doesNotMatch(page[name], /partly covers 4|20 are still open/)
  }
  assert.equal((page['HUB-R0002.html'].match(/class="badge /g) ?? []).length, 24)
  assert.match(page['checks.svg'], /7 passed in scope, 8 partial, 9 pending/)
})

test('the second report refuses substituted proof files and an unreviewed manifest', () => {
  const dir = mkdtempSync(join(tmpdir(), 'kylix-page-'))
  try {
    cpSync(join(reports, 'HUB-R0002'), dir, { recursive: true })
    const proof = join(dir, 'data/evidence/HUB-SEC-05-HUB.json')
    const bytes = readFileSync(proof)
    writeFileSync(proof, Buffer.concat([bytes, Buffer.from(' ')]))
    assert.throws(() => render(dir), /differs from the manifest/)
    writeFileSync(proof, bytes)
    const manifest = join(dir, 'data/manifest.json')
    writeFileSync(manifest, readFileSync(manifest, 'utf8') + ' ')
    assert.throws(() => render(dir), /Review the second report again: manifest/)
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('the third report says that it is partial and names every gap', () => {
  const dir = join(reports, 'HUB-R0003'), d = thirdFacts(dir), page = render(dir)
  const ids = state => d.controls.filter(c => c.state === state).map(c => c.id.slice(4))
  assert.deepEqual(ids('passed'), ['04', '05', '07', '08', '09', '10', '11', '12', '20', '23', '24'])
  assert.deepEqual(ids('partial'), ['01', '02', '03', '06', '17', '19', '21', '22'])
  assert.deepEqual(ids('pending'), ['13', '14', '15', '16', '18'])
  for (const name of ['HUB-R0003.html', 'README.md']) {
    assert.match(page[name], /This is a partial report\. 11 of 24 checks passed/)
    assert.match(page[name], /PARTIAL REPORT\. 35 of 52 cases have evidence/)
    assert.match(page[name], /No human audited the code/)
    for (const c of d.controls) for (const gap of c.missing) assert.ok(page[name].includes(gap), gap)
  }
  assert.match(page['HUB-R0003.html'], /<title>[^<]*Partial report/)
})

test('the third report refuses a changed file and another manifest', () => {
  const dir = mkdtempSync(join(tmpdir(), 'kylix-page-'))
  try {
    cpSync(join(reports, 'HUB-R0003'), dir, { recursive: true })
    const proof = join(dir, 'data/evidence/HUB-SEC-21-DOT.json'), manifest = join(dir, 'data/manifest.json')
    const before = readFileSync(proof)
    writeFileSync(proof, before + ' ')
    assert.throws(() => render(dir), /differs from the manifest/)
    writeFileSync(proof, before)
    writeFileSync(manifest, readFileSync(manifest, 'utf8').replace('PARTIAL REPORT', 'FULL REPORT'))
    assert.throws(() => render(dir), /reviewed/)
  } finally { rmSync(dir, { recursive: true }) }
})
