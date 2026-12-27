import { readFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { files, inNewFolder, stop, test } from './sec-09/hub.mjs'

// Run only the named accounting examples and the inherited settings check.
export function fixture(contract, sources, names) {
  const extra = Object.fromEntries(sources.map(file => [
    'test/' + file.split('/').at(-1), readFileSync(new URL(file, import.meta.url)),
  ]))
  const checks = ['test_settingsAreTheLiveOnes', ...names]
  const run = inNewFolder(files, folder => test(folder, [
    '--match-contract', '^' + contract + '$',
    '--match-test', '^(' + checks.join('|') + ')\\(',
    '--threads', '2',
  ]), extra)
  if (!run.ok) { console.error(run.output); stop('local accounting checks failed') }
  const passed = run.output.split('\n').filter(line => line.startsWith('[PASS] '))
  if (passed.length !== checks.length || !checks.every(name => passed.some(line => line.startsWith('[PASS] ' + name + '()')))) {
    console.error(run.output)
    stop('unexpected test selection')
  }
  console.log(passed.join('\n'))
}

export function accounting(contract, sources, names) {
  fixture(contract, sources, names)
  const replay = spawnSync(process.execPath, ['proofs/sec-21/run.mjs'], { cwd: new URL('../', import.meta.url), stdio: 'inherit' })
  if (replay.status !== 0) stop('historical USDC observation incomplete')
  console.log('PASSED:', contract, 'and historical USDC reconciliation')
}
