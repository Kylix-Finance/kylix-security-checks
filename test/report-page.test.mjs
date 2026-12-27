import assert from 'node:assert/strict'
import { cpSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { facts, render } from '../src/report-page.mjs'

const reports = new URL('../reports/', import.meta.url).pathname
// The digests signed on Hub. They keep the copy in this repository honest.
const signed = { 'HUB-R0001': '63968178b5ed9826a34f9e50eb3bbe2ff573d9c90cf51360ee76fc7482685c26' }

test('every published chart is drawn from the signed report', () => {
  assert.deepEqual(readdirSync(reports).sort(), Object.keys(signed))
  for (const [id, expected] of Object.entries(signed)) {
    const dir = join(reports, id), files = render(dir)
    assert.equal(facts(dir).digest, expected)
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
