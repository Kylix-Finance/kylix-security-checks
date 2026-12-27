// Repeats the SEC-09 rounding proof: npm run sec-09
// Reads the code of Kylix from Polkadot Hub, runs the tests on it, then breaks the code and expects the tests to fail.
// Sends nothing to Hub, and needs no key or wallet.
import { createHash } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = fileURLToPath(new URL('.', import.meta.url))
// The test files are read once, so every run uses the same ones.
const FIXTURE = Object.fromEntries(['foundry.toml', 'test/Kylix.sol', 'test/Rounding.t.sol'].map(file => [file, readFileSync(join(here, file))]))
const rpc = process.env.HUB_ETH_RPC || 'https://eth-rpc.polkadot.io'
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex')
const stop = message => { console.error(`FAILED: ${message}`); process.exit(1) }

// name in the test, name in report HUB-R0001, address on Hub
const CODE = [
  ['proxy', 'lending-core', '0xa6baaabb945fd417928c408f0572e02ef5089131'],
  ['implementation', 'lending-core-implementation', '0xb043d2a2e20ea447e86d78203e5f3181b5f1264b'],
  ['administration', 'core-administration', '0xb4d389c7c1c5c822b1d28af854f7d8612fa4864a'],
  ['claims', 'core-claims', '0xc61b77315cb92cefb0b191ebd75e3109f299ab4b'],
  ['math', 'core-math', '0x27ddb8d7ee6958baff0eedfb9c7c97f50b773964'],
  ['operations', 'core-operations', '0x177fe8728e173a40eee179de77df5cb35e569b77'],
  ['preferences', 'core-preferences', '0x21b895015f987777ac019db756cd2a459be53885'],
  ['risk-configuration', 'core-risk-configuration', '0xd4d6471c01cd8c814c563d8ab4235fb22983fb18'],
  ['settlement', 'core-settlement', '0x3337971e0c9a726f15dd14165b5164d407fb4bdf'],
  ['settlement-math', 'core-settlement-math', '0x23bdb356619c97f8c795cd2f64a32b3d3f55ea99'],
  ['router', 'oracle-router', '0x1c1d781d7c810d1864a178191ccaca586c67745b'],
]
const POOLS = { usdc: '0000053900000000000000000000000001200000', usdt: '000007c000000000000000000000000001200000', dot: '0'.repeat(40) }

const TESTS = [
  'testFuzz_everyRemainderIsSmallAndAccountedFor(uint256) (runs: 256,', 'test_everyOperationHappens()', 'test_settingsAreTheLiveOnes()',
  'test_lendersLoseEverythingUsdc()', 'test_lendersLoseEverythingUsdt()', 'test_lendersLoseEverythingDot()',
]

// Each bug changes a few bytes of the live code: [file, position, right bytes, wrong bytes]. `caught` is how a test must notice it.
const BUGS = [
  { bug: 'Everything that must round up rounds down', caught: 'the pool does not add up', patch: [['claims', 10381, '01', '00'], ['math', 6226, '01', '00'], ['operations', 18431, '01', '00'], ['settlement', 14955, '01', '00'], ['settlement-math', 9877, '01', '00']] },
  { bug: 'A withdrawal costs slightly too few shares', caught: 'withdrawn shares must round up', patch: [['math', 4229, '1848', '17d3']] },
  { bug: 'A repayment removes slightly too much debt', caught: '0x3da3bbae', patch: [['math', 6770, '17d3', '1848']] }, // Kylix itself refuses this one: MaxPayment
  { bug: 'Reserves take slightly too much interest', caught: 'reserves receive 10%, rounded down', patch: [['math', 9504, '17d3', '1848']] },
  { bug: 'A withdrawal remainder is recorded in the wrong place', caught: 'a remainder is not in the buffer', patch: [['math', 4466, '40', '20']] },
  { bug: 'A liquidator receives slightly too much collateral', caught: 'the receipt has the wrong collateral', patch: [['settlement-math', 11136, 'be', '8b']] },
  { bug: 'The remainder of a loss is recorded in the wrong place', caught: 'reserves used', patch: [['math', 2493, '40', '20'], ['settlement-math', 11798, '40', '20']] },
]

const call = async (method, params) => {
  for (let attempt = 1; ; attempt++) {
    try {
      const reply = await fetch(rpc, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }), signal: AbortSignal.timeout(30_000) })
      const { result, error } = await reply.json()
      if (error || result == null) throw Error(error?.message ?? 'empty answer')
      return result
    } catch (error) {
      if (attempt === 4) stop(`Polkadot Hub did not answer ${method}: ${error.message}`)
      await new Promise(done => setTimeout(done, attempt * 2000))
    }
  }
}

// The compiler and test program, at fixed versions with fixed digests. On other systems, Foundry must be installed.
const tools = async () => {
  if (process.platform !== 'linux' || process.arch !== 'x64') {
    if (spawnSync('forge', ['--version']).status !== 0) stop('install Foundry first: https://getfoundry.sh')
    return ['forge', '0.8.38']
  }
  const folder = join(here, 'tools'), forge = join(folder, 'forge'), solc = join(folder, 'solc')
  const download = async (url, digest) => {
    console.log(`   downloading ${url.split('/').at(-1)}`)
    const bytes = Buffer.from(await (await fetch(url)).arrayBuffer())
    if (sha256(bytes) !== digest) stop(`${url} is not the expected file`)
    return bytes
  }
  mkdirSync(folder, { recursive: true })
  if (!existsSync(solc)) {
    const bytes = await download('https://github.com/argotorg/solidity/releases/download/v0.8.38/solc-static-linux', '65c3180a336eabb6bdc4bbd49cc405aeb233976964ae6c11fba2a6c8be8f3243')
    writeFileSync(solc, bytes); chmodSync(solc, 0o755)
  }
  // The digest of the program inside the archive, checked again on every run.
  const forgeDigest = '678fdce22159d43ece16eb49a3a3e7196203988fc1fc97c5b4555a538f8f49d3'
  if (!existsSync(forge)) {
    const bytes = await download('https://github.com/foundry-rs/foundry/releases/download/nightly-cc29fe1ce8ba9366dc3bdb57ddf790d51420cfd5/foundry_nightly_linux_amd64.tar.gz', '3bea287e11b92cf8144a0d0aaffe8cba9fe9dc6d7bcaf88c8d1375f060ae4ee7')
    const archive = join(folder, 'foundry.tar.gz')
    writeFileSync(archive, bytes)
    if (spawnSync('tar', ['-xzf', archive, '-C', folder, 'forge']).status !== 0) stop('could not unpack Foundry')
    rmSync(archive)
  }
  for (const [file, digest] of [[solc, '65c3180a336eabb6bdc4bbd49cc405aeb233976964ae6c11fba2a6c8be8f3243'], [forge, forgeDigest]]) {
    if (sha256(readFileSync(file)) !== digest) stop(`${file} is not the expected file. Delete it and start again`)
  }
  return [forge, solc]
}

console.log('1. Get the test tools')
const [forge, solc] = await tools()
console.log(`   ${spawnSync(forge, ['--version'], { encoding: 'utf8' }).stdout.split('\n')[0]}, Solidity 0.8.38`)
// Settings of Foundry on this computer must not change which tests run, or how often.
const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !/^(FOUNDRY|DAPP|FORGE)_/i.test(name)))
Object.assign(env, { FOUNDRY_DISABLE_NIGHTLY_WARNING: '1', FOUNDRY_PROFILE: 'default' })
const SETTINGS = { src: 'test', test: 'test', libs: [], remappings: [], evm_version: 'paris', via_ir: true, optimizer_runs: 1, ffi: false, match_test: null, no_match_test: null, match_contract: null, no_match_contract: null, match_path: null, no_match_path: null }
const test = folder => {
  const settings = JSON.parse(spawnSync(forge, ['config', '--json', '--root', folder], { cwd: folder, encoding: 'utf8', env }).stdout || '{}')
  for (const [name, value] of Object.entries(SETTINGS)) if (JSON.stringify(settings[name] ?? null) !== JSON.stringify(value)) stop(`a Foundry setting on this computer changes the test: ${name}`)
  if (settings.fuzz?.runs !== 256 || BigInt(settings.fuzz?.seed ?? 0) !== 0x5ec09n) stop('a Foundry setting on this computer changes the number of tests')
  const run = spawnSync(forge, ['test', '--root', folder, '--use', solc, '-vv'], { cwd: folder, encoding: 'utf8', maxBuffer: 1 << 28, env })
  return { ok: run.status === 0, output: `${run.stdout}\n${run.stderr}` }
}

console.log('2. Read Kylix from Polkadot Hub')
if (BigInt(await call('eth_chainId', [])) !== 420420419n) stop('this server is not Polkadot Hub')
const { number: block, hash, timestamp } = await call('eth_getBlockByNumber', ['finalized', false])
if (![block, timestamp].every(value => /^0x[0-9a-f]+$/.test(value)) || !/^0x[0-9a-f]{64}$/.test(hash)) stop('the server gave an invalid block')
if (Math.abs(Date.now() / 1000 - Number(timestamp)) > 600) stop('the last final block of this server is more than 10 minutes old. Check the clock of your computer or use another server')
const manifest = readFileSync(new URL('../../reports/HUB-R0001/data/manifest.json', import.meta.url))
if (sha256(manifest) !== '63968178b5ed9826a34f9e50eb3bbe2ff573d9c90cf51360ee76fc7482685c26') stop('the copy of report HUB-R0001 was changed')
const report = JSON.parse(manifest)
const digests = {}
JSON.stringify(report, (_, value) => { if (value?.category === 'contract-code') digests[value.component] = value.value; return value })
const files = {}
for (const [name, component, address] of CODE) {
  files[name] = await call('eth_getCode', [address, block])
  if (sha256(Buffer.from(files[name].slice(2), 'hex')) !== digests[`code-${component}`]) stop(`the code of ${component} is not the code in report HUB-R0001`)
}
const [core, implementation] = [CODE[0][2], CODE[1][2]]
const current = await call('eth_getStorageAt', [core, '0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc', block])
if (!current.endsWith(implementation.slice(2))) stop('Kylix now uses a newer version. This proof is for the older one')
const router = await call('eth_call', [{ to: core, data: '0x55a29e91' }, block])
if (`0x${router.slice(-40)}` !== CODE.find(([name]) => name === 'router')[2]) stop('Kylix now uses another price router. This proof is for the older one')
for (const [name, asset] of Object.entries(POOLS)) {
  for (const [file, selector] of [['pool', '0xbbe4f6db'], ['seed', '0xb20d46bf'], ['dust', '0x1d0855e4']]) {
    files[`${file}-${name}`] = await call('eth_call', [{ to: core, data: `${selector}${asset.padStart(64, '0')}` }, block])
  }
}
if ((await call('eth_getBlockByNumber', [block, false])).hash !== hash) stop('the server changed its answer for the same block. Start again')

// Every run and every bug gets a new folder, with the files that were checked above.
const inNewFolder = (code, work) => {
  const folder = mkdtempSync(join(here, 'run-'))
  try {
    for (const item of ['test', 'code']) mkdirSync(join(folder, item))
    for (const [file, bytes] of Object.entries(FIXTURE)) writeFileSync(join(folder, file), bytes)
    for (const [name, hex] of Object.entries(code)) writeFileSync(join(folder, 'code', `${name}.hex`), hex)
    return work(folder)
  } finally { rmSync(folder, { recursive: true, force: true }) }
}
console.log(`   ${CODE.length} contracts at block ${Number(block)}, ${hash}\n   Their code is the code in report HUB-R0001`)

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
