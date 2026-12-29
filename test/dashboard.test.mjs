import { readFileSync, existsSync } from 'node:fs'
import assert from 'node:assert/strict'
import test from 'node:test'
import { dashboard } from '../src/dashboard.mjs'

test('the dashboard matches published report pages and links to local files', () => {
  const read = path => readFileSync(path, 'utf8')
  for (const [path, body] of Object.entries(dashboard(read('README.md')))) {
    assert.equal(read(path), body, 'Run node src/dashboard.mjs')
  }
  for (const [, path] of read('README.md').matchAll(/\]\(([^)#]+)/g)) {
    if (!/^(https:|mailto:)/.test(path)) assert.ok(existsSync(path), path)
  }
})
