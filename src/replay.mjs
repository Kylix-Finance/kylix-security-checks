import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { canonical, digest, parseStrict } from './canonical.mjs'
import { runnerDigest } from './catalog.mjs'
import { assess } from './outcomes.mjs'

const ceil = (a, b) => (a + b - 1n) / b

// Two feeds must both be fresh and agree. Otherwise only actions that need no price stay open.
function priceGate({ now, limits, feeds }) {
  const [a, b] = feeds
  const age = f => now - f.timestamp
  for (const n of [now, limits.maxAgeSeconds, limits.futureToleranceSeconds, limits.maxSkewSeconds, limits.maxDeviationPpm, ...feeds.filter(Boolean).map(f => f.timestamp)]) {
    if (!Number.isSafeInteger(n) || n < 0) throw new Error('Times and limits must be whole numbers')
  }
  let reason = null
  if (feeds.length !== 2 || feeds.some(f => !f || BigInt(f.price) <= 0n)) reason = 'source-unavailable'
  else if (feeds.some(f => age(f) < -limits.futureToleranceSeconds)) reason = 'future-timestamp'
  else if (feeds.some(f => age(f) > limits.maxAgeSeconds)) reason = 'stale'
  else if (Math.abs(a.timestamp - b.timestamp) > limits.maxSkewSeconds) reason = 'timestamp-skew'
  else {
    const [low, high] = [BigInt(a.price), BigInt(b.price)].sort((x, y) => (x < y ? -1 : x > y ? 1 : 0))
    if (ceil((high - low) * 1000000n, low) > BigInt(limits.maxDeviationPpm)) reason = 'sources-disagree'
    else return { usable: true, reason: null, low: low.toString(), high: high.toString(), allowed: ['borrow', 'liquidate', 'repay', 'supply', 'withdraw-with-debt', 'withdraw-without-debt'] }
  }
  return { usable: false, reason, low: null, high: null, allowed: ['repay', 'supply', 'withdraw-without-debt'] }
}

// Loans share one falling collateral price. A keeper repays half of an unsafe loan each time it can.
// If the collateral no longer covers the debt plus the bonus, the loan is settled and the rest is lost.
function settlementDelay(p, restoredAt) {
  const PPM = 1000000n
  const unit = BigInt(p.settlementUnit)
  const bonus = PPM + BigInt(p.bonusPpm)
  const [start, end, duration] = [BigInt(p.price.start), BigInt(p.price.end), BigInt(p.price.minutes)]
  const loans = Array.from({ length: p.loans }, () => ({ collateral: BigInt(p.collateralPerLoan), debt: BigInt(p.debtPerLoan) }))
  const keepers = []
  const opened = BigInt(p.debtPerLoan) * BigInt(p.loans)
  let covers = null // tells whether a loan's collateral still covers its debt plus the bonus
  let paid = 0n, writtenOff = 0n, firstSettlementAt = null, firstFundingDelayAt = null
  for (let minute = 0; minute <= p.untilMinute; minute++) {
    for (const k of p.keepers) if (k.fromMinute === minute) keepers.push(BigInt(k.amount))
    if (minute < restoredAt) continue
    const t = BigInt(Math.min(minute, p.price.minutes))
    // price = priceNum / priceDen, kept exact
    const priceNum = start * duration - (start - end) * t
    const priceDen = BigInt(p.price.scale) * duration
    covers = loan => loan.collateral * priceNum * PPM >= loan.debt * bonus * priceDen
    for (const loan of loans) {
      if (!loan.debt || loan.collateral * priceNum * BigInt(p.liquidationThresholdPpm) >= loan.debt * priceDen * PPM) continue
      const covered = covers(loan)
      const wanted = covered ? loan.debt / 2n : ceil(ceil(loan.collateral * priceNum * PPM, priceDen * bonus), unit) * unit
      const due = wanted < loan.debt ? wanted : loan.debt
      const wallet = keepers.findIndex(k => k >= due)
      if (wallet < 0) { firstFundingDelayAt ??= minute; continue }
      keepers[wallet] -= due
      paid += due
      firstSettlementAt ??= minute
      if (covered) {
        loan.collateral -= due * bonus * priceDen / (PPM * priceNum)
        loan.debt -= due
      } else {
        writtenOff += loan.debt - due
        loan.debt = 0n
        loan.collateral = 0n
      }
    }
  }
  const remainingDebt = loans.reduce((sum, l) => sum + l.debt, 0n)
  if (paid + writtenOff + remainingDebt !== opened) throw new Error('Debt does not reconcile')
  const outcome = assess({
    assetId: p.debtAsset, decimals: p.decimals,
    claims: [{ id: 'lender-principal', amount: p.supplied }],
    recoveries: [
      { id: 'cash-not-lent', amount: (BigInt(p.supplied) - opened).toString() },
      { id: 'paid-by-keepers', amount: paid.toString() },
      // An uncovered loan that nobody settled yet has no known recovery.
      { id: 'debt-still-covered', amount: loans.every(l => covers?.(l)) ? remainingDebt.toString() : null }
    ],
    costs: [], reserves: p.reserves
  })
  return { serviceRestoredAt: restoredAt, firstSettlementAt, firstFundingDelayAt, paid: paid.toString(), remainingDebt: remainingDebt.toString(), outcome }
}

// Loan and collateral use the same token, so a price fall changes value but not token amounts.
function sameAssetReprice(p) {
  return p.prices.map(price => {
    const outcome = assess({
      assetId: p.asset, decimals: p.decimals,
      claims: [{ id: 'lender', amount: p.supplied }],
      recoveries: [
        { id: 'cash-not-lent', amount: (BigInt(p.supplied) - BigInt(p.debt)).toString() },
        { id: 'debt-covered-by-collateral', amount: (BigInt(p.debt) < BigInt(p.collateral) ? p.debt : p.collateral) }
      ],
      costs: [], reserves: []
    })
    return { price, outcome, lenderValue: ((BigInt(p.supplied) - BigInt(outcome.residualShortfall)) * BigInt(price) / 10n ** BigInt(p.priceDecimals)).toString() }
  })
}

const models = {
  'accounting': p => ({ outcome: assess(p) }),
  'price-gate': p => ({ steps: p.steps.map(s => ({ step: s.step, ...priceGate({ ...p, ...s }) })) }),
  'settlement-delay': p => ({ runs: p.serviceRestoredAt.map(m => settlementDelay(p, m)) }),
  'same-asset-reprice': p => ({ runs: sameAssetReprice(p) })
}

// Every asserted field must match. Extra observed fields are allowed and stay in the output.
function mismatch(expected, observed, path = '') {
  if (expected === null || typeof expected !== 'object') return Object.is(expected, observed) ? null : `${path}: expected ${JSON.stringify(expected)}, observed ${JSON.stringify(observed)}`
  if (Array.isArray(expected) && (!Array.isArray(observed) || observed.length !== expected.length)) return `${path}: list differs`
  for (const key of Object.keys(expected)) {
    const found = mismatch(expected[key], observed && Object.hasOwn(observed, key) ? observed[key] : undefined, `${path}/${key}`)
    if (found) return found
  }
  return null
}

const asserted = v => (v !== null && typeof v === 'object' ? Object.values(v).some(asserted) : true)

export function runCase(file) {
  if (file.schemaVersion !== 1 || !Object.hasOwn(models, file.model)) throw new Error('Unsupported case model')
  if (!file.assert || !asserted(file.assert)) throw new Error('A case must assert at least one value')
  const observed = models[file.model](file.input)
  const reason = mismatch(file.assert, observed)
  return { observed, result: reason ? 'failed' : 'passed', reason }
}

export function replay(root, catalogPath = 'catalog/hub.json') {
  const catalogBytes = readFileSync(new URL(catalogPath, root))
  const catalog = parseStrict(catalogBytes)
  if (catalog.revisions.runner !== runnerDigest(root)) throw new Error('The replay code differs from the one named by the catalog')
  const attempts = catalog.cases.filter(c => c.evidenceKind === 'model' && c.reproducibility === 'public').map(c => {
    const bytes = readFileSync(new URL(c.fixture.path, root))
    if (digest(bytes) !== c.fixture.sha256) throw new Error(`Input of ${c.id} differs from the catalog`)
    const { observed, result, reason } = runCase(parseStrict(bytes))
    return { caseId: c.id, controls: c.controls, evidenceKind: c.evidenceKind, expected: c.expected, inputDigest: c.fixture.sha256, observed, result, reason }
  })
  const results = { schemaVersion: 1, campaignId: catalog.campaignId, catalogDigest: digest(catalogBytes), attempts }
  return { ...results, resultsDigest: digest(canonical(results)) }
}

// The exact file a public case leaves behind.
const outputPath = id => `cases/${id}.json`
export const evidenceOf = a => canonical({ caseId: a.caseId, observed: a.observed })

const summary = a => (a.result === 'passed' ? 'Every declared value matched' : 'A declared value did not match')

// True only when a report holds the same verdict, the same wording and the same numbers as this replay.
export function sameResults(replayed, attempts) {
  if (!replayed.length) throw new Error('There is no public case to repeat')
  return replayed.every(a => {
    const own = attempts.filter(r => r.caseId === a.caseId)
    // Every attempt is checked, not only the last. One that did not finish may not claim an observation.
    return ['passed', 'failed'].includes(own.at(-1)?.result) && own.every(r => {
      // Files under cases/ are scenario outputs. An attempt may list only its own, and only once it finished.
      const outputs = r.files.filter(f => f.path.startsWith('cases/'))
      if (!['passed', 'failed'].includes(r.result)) return r.observed === null && !outputs.length
      return r.result === a.result && r.observed === summary(a) && r.reason === a.reason && outputs.length > 0 && outputs.every(f => f.path === outputPath(a.caseId) && f.sha256 === digest(evidenceOf(a)))
    })
  })
}

// One attempt per catalog case. A case that is not public is named, but nothing it produced is.
export function publicAttempts(catalog, replayed, observedAt) {
  const outputs = {}
  const attempts = catalog.cases.map((c, i) => {
    const a = replayed.find(r => r.caseId === c.id)
    const row = {
      attemptId: `A-${String(i + 1).padStart(4, '0')}`, retryOf: null, caseId: c.id, controls: c.controls, evidenceKind: c.evidenceKind, expected: c.expected,
      environment: 'Offline replay of synthetic inputs', toolVersions: { node: process.versions.node }, command: 'node src/replay.mjs --catalog catalog/hub.json',
      inputDigest: c.fixture.sha256, observedAt
    }
    if (!a) return { ...row, observed: null, result: 'pending', reason: 'Not part of the public run', disclosure: c.reproducibility === 'public' ? 'public' : 'withheld', files: [] }
    const path = outputPath(c.id), bytes = evidenceOf(a)
    outputs[path] = Buffer.from(bytes)
    return { ...row, observed: summary(a), result: a.result, reason: a.reason, disclosure: 'public', files: [{ path, size: Buffer.byteLength(bytes), sha256: digest(bytes) }] }
  })
  return { attempts, outputs }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const at = process.argv.indexOf('--catalog')
  if (at < 0 || !process.argv[at + 1]) { console.error('Usage: node src/replay.mjs --catalog catalog/hub.json'); process.exit(2) }
  const out = replay(new URL('../', import.meta.url), process.argv[at + 1])
  process.stdout.write(canonical(out))
  process.exit(!out.attempts.length ? 2 : out.attempts.every(a => a.result === 'passed') ? 0 : 1)
}
