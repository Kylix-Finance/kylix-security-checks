import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { files, inNewFolder, test } from '../sec-09/hub.mjs'
const read = path => readFileSync(new URL(path, import.meta.url))
const run = inNewFolder(files, folder => test(folder, [
  '--match-contract', '^ExtendedTest$', '--match-test', '^test_(r3|settings)', '--threads', '2'
]), { 'test/Deposit.t.sol': read('../sec-05/Deposit.t.sol'), 'test/Extended.t.sol': read('Extended.t.sol') })
assert.ok(run.ok, run.output)
const lines = run.output.split('\n').map(s => s.trim()).filter(s => /^(\[PASS\]|rawUSDC:)/.test(s))
assert.equal(lines.length, 7)
console.log(lines.join('\n'))
console.log('PASSED: fixed-time price ticks and local USDC losses, with zero reserves')
