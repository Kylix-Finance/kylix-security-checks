// Repeats the SEC-09 rounding proof: npm run sec-09
// Reads the code of Kylix from Polkadot Hub, runs the tests on it, then breaks the code and expects the tests to fail.
// Sends nothing to Hub, and needs no key or wallet.
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { files, here, inNewFolder, stop, test } from './hub.mjs'

const TESTS = [
  'testFuzz_everyRemainderIsSmallAndAccountedFor(uint256) (runs: 256,', 'test_everyOperationHappens()', 'test_settingsAreTheLiveOnes()',
  'test_lendersLoseEverythingUsdc()', 'test_lendersLoseEverythingUsdt()', 'test_lendersLoseEverythingDot()',
]

// Each bug changes a few bytes of the live code: [file, position, right bytes, wrong bytes]. `caught` is how a test must notice it.
const BUGS = [
  // The same instruction is in the contracts claims, operations and settlement. The tests do not notice a wrong one there. See the README.
  { bug: 'Pool amounts that must round up round down', caught: 'the pool does not add up', patch: [['math', 6226, '01', '00']] },
  { bug: 'Liquidation amounts that must round up round down', caught: '0x5566f393', patch: [['settlement-math', 9877, '01', '00']] }, // Kylix itself refuses this one: LedgerInvariant
  { bug: 'A withdrawal costs slightly too few shares', caught: 'withdrawn shares must round up', patch: [['math', 4229, '1848', '17d3']] },
  { bug: 'A repayment removes slightly too much debt', caught: '0x3da3bbae', patch: [['math', 6770, '17d3', '1848']] }, // Kylix itself refuses this one: MaxPayment
  { bug: 'Reserves take slightly too much interest', caught: 'reserves receive 10%, rounded down', patch: [['math', 9504, '17d3', '1848']] },
  { bug: 'A withdrawal remainder is recorded in the wrong place', caught: 'a remainder is not in the buffer', patch: [['math', 4466, '40', '20']] },
  { bug: 'A liquidator receives slightly too much collateral', caught: 'the receipt has the wrong collateral', patch: [['settlement-math', 11136, 'be', '8b']] },
  { bug: 'The remainder of a loss is recorded in the wrong place', caught: 'reserves used', patch: [['math', 2493, '40', '20'], ['settlement-math', 11798, '40', '20']] },
]

console.log('3. Run the tests on that code. This takes about four minutes')
const live = inNewFolder(files, test)
if (!live.ok) { console.log(live.output); stop('a test failed on the live code') }
if (!live.output.includes('Ran 6 tests for test/Rounding.t.sol:RoundingTest')) stop('another set of tests ran')
for (const name of TESTS) if (!live.output.includes(`[PASS] ${name}`)) stop(`this test did not run: ${name}`)
console.log(live.output.split('\n').filter(line => /^\[PASS\]|USDC \d/.test(line)).map(line => `   ${line.trim()}`).join('\n'))

console.log('4. Put one rounding bug at a time into a copy. The tests must notice each one')
for (const { bug, caught, patch } of BUGS) {
  const code = { ...files }
  for (const [name, position, right, wrong] of patch) {
    const hex = code[name], at = 2 + position * 2
    if (hex.slice(at, at + right.length) !== right) stop(`the bytes to change are not in ${name}`)
    code[name] = hex.slice(0, at) + wrong + hex.slice(at + wrong.length)
  }
  const broken = inNewFolder(code, test), failures = broken.output.match(/^\[FAIL.*$/gm) ?? []
  if (broken.ok || !failures.length || failures.some(line => line.includes('setUp()'))) stop(`the tests did not notice: ${bug}`)
  if (!failures.some(line => line.includes(caught))) stop(`the tests noticed "${bug}" for another reason: ${failures[0]}`)
  console.log(`   noticed: ${bug}`)
}
// The checked code, for people who want to continue with it.
rmSync(join(here, 'code'), { recursive: true, force: true })
mkdirSync(join(here, 'code'))
for (const [name, hex] of Object.entries(files)) writeFileSync(join(here, 'code', `${name}.hex`), hex)
console.log(`PASSED: ${TESTS.length} tests on the live code, and ${BUGS.length} of ${BUGS.length} bugs noticed`)
