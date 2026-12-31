import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { canonical, digest, parseStrict } from './canonical.mjs'
import { buildCatalog } from './catalog.mjs'
import { serviceNames, withoutBaseline } from './services.mjs'

export const third = 'HUB-CHECK-3'
export const previous = 'ecbe5ab4d25a3da630b9e31bf8c5fb70f82a3e4751405f3f25f13ac6b79565b1'
const root = new URL('../', import.meta.url)
const read = path => readFileSync(new URL(path, root))

export function preserve(catalog) {
  const manifest = read('reports/HUB-R0002/data/manifest.json')
  assert.equal(digest(manifest), previous)
  const bytes = read('reports/HUB-R0002/data/catalog.json')
  assert.equal(digest(bytes), parseStrict(manifest).catalogDigest)
  const prior = parseStrict(bytes)
  assert.equal(catalog.campaignId, third)
  assert.deepEqual(catalog.controls, prior.controls)
  for (const old of prior.cases) {
    const found = catalog.cases.find(c => c.id === old.id)
    assert.ok(found, old.id)
    if (old.evidenceKind === 'model') assert.deepEqual(found, old)
    else {
      assert.equal(found.fixture.path, old.fixture.path)
      const restored = old.id === 'HUB-SEC-19-SERVICES' && old.reproducibility === 'unavailable' && found.reproducibility === 'public'
      assert.deepEqual({ ...found, fixture: old.fixture }, restored ? { ...old, reproducibility: 'public' } : old)
    }
  }
  for (const control of catalog.controls) for (const kind of control.requiredEvidence) {
    assert.ok(catalog.cases.some(c => c.controls.includes(control.id) && c.evidenceKind === kind), control.id + ' ' + kind)
  }
  assert.equal(canonical(catalog), canonical(buildCatalog(parseStrict(read('catalog/source.json')), root)))
}

export function authorize(catalog, options) {
  preserve(catalog)
  assert.equal(options.scope, digest(canonical(catalog)))
  if (options.report === 'HUB-R9999') {
    assert.equal(options.sequence, '1')
    assert.equal(options.previous, undefined)
    return
  }
  assert.equal(options.report, 'HUB-R0003')
  assert.equal(options.sequence, '3')
  assert.equal(options.previous, previous)
  assert.equal(catalog.expiry.approval, 'approved', 'Scope approval missing')
  // A case is checked in public or named as missing. Nothing else can enter an official report.
  assert.ok(catalog.cases.every(c => ['public', 'unavailable'].includes(c.reproducibility)), 'A case is neither public nor named as missing')
}

const openCases = catalog => catalog.cases.filter(c => c.reproducibility === 'unavailable').map(c => c.id)

// The first limit in every report that is not complete. The verifier builds the same sentence itself and compares it.
export function partialLabel(catalog, services) {
  const open = openCases(catalog)
  if (!open.length && !services.length) return null
  return 'PARTIAL REPORT. ' + (catalog.cases.length - open.length) + ' of ' + catalog.cases.length + ' cases have evidence.' +
    (open.length ? ' Cases without evidence: ' + open.join(', ') + '.' : '') +
    (services.length ? ' Service settings not confirmed: ' + [...services].sort().join(', ') + '. No check that depends on them counts as passed.' : '')
}

const dimensions = ['integrity', 'provenance', 'scope', 'release', 'order', 'reproducibility', 'code', 'configuration', 'freshness', 'history']

export function matchesScope(c, catalog) {
  const same = (a, b) => Array.isArray(a) && a.length === b.length && a.every((id, i) => id === b[i])
  return Array.isArray(c?.controls) && Array.isArray(c?.cases) &&
    same(c.controls.map(x => x.id), catalog.controls.map(x => x.id)) &&
    same(c.cases.map(x => x.id), catalog.cases.map(x => x.id)) &&
    c.controls.every(x => same(x.cases, catalog.cases.filter(k => k.controls.includes(x.id)).map(k => k.id)))
}

// The only summary that a partial report may have: every public case passed once, every missing case is open, and the rest follows from that.
function expectedCoverage(catalog, services) {
  const open = new Set(openCases(catalog))
  const cases = catalog.cases.map(c => ({ id: c.id, state: open.has(c.id) ? 'pending' : 'passed', attempts: 1, disclosure: open.has(c.id) ? 'withheld' : 'public' }))
  const controls = catalog.controls.map(k => {
    const own = catalog.cases.filter(c => c.controls.includes(k.id))
    const kinds = own.filter(c => !open.has(c.id)).map(c => c.evidenceKind)
    const missingEvidence = k.requiredEvidence.filter(e => !kinds.includes(e))
    const withheld = own.some(c => open.has(c.id))
    const blocked = services.length > 0 && k.dependencies.includes('service-configuration')
    const state = missingEvidence.length === k.requiredEvidence.length ? 'pending' : withheld || blocked || missingEvidence.length ? 'partial' : 'passed'
    return { id: k.id, state, cases: own.map(c => c.id), missingEvidence, withheld }
  })
  const tally = (items, names) => Object.fromEntries(names.map(n => [n, items.filter(i => i.state === n).length]))
  return {
    controls, cases, completeness: 'match', publicCoverage: 'partial',
    counts: { controls: controls.length, attempts: cases.length, controlStates: tally(controls, ['passed', 'partial', 'failed', 'pending']), cases: tally(cases, ['passed', 'failed', 'skipped', 'pending', 'inconclusive']) }
  }
}

// An official report with gaps. Its label must name every gap, and everything else must be exactly as expected.
// The expected values are worked out here. Nothing in the result is trusted, because it can come from a file.
export function partial(result) {
  try {
    const bytes = read('catalog/hub.json')
    const catalog = parseStrict(bytes)
    const services = result.drift.unknown.map(u => u.component)
    const label = partialLabel(catalog, services)
    const drift = {
      changed: [], reassess: [],
      unknown: [...new Set(services)].map(component => ({ component, category: 'service-configuration' })),
      unconfirmed: services.length ? catalog.controls.filter(k => k.dependencies.includes('service-configuration')).map(k => k.id) : []
    }
    const { block, ...seen } = result.drift
    return label !== null && result.limitations[0] === label &&
      result.reportId === 'HUB-R0003' && catalog.expiry.approval === 'approved' && result.catalogDigest === digest(bytes) &&
      Number.isSafeInteger(block) && block > 0 && canonical(seen) === canonical(drift) &&
      services.every(s => serviceNames.includes(s)) && withoutBaseline().every(s => services.includes(s)) &&
      canonical(result.coverage) === canonical(expectedCoverage(catalog, services)) &&
      dimensions.every(k => result.dimensions[k].status === 'match')
  } catch { return false }
}

export function complete(result) {
  const bytes = read('catalog/hub.json')
  const catalog = parseStrict(bytes)
  const c = result?.coverage
  return result?.reportId === 'HUB-R0003' && c?.publicCoverage === 'full' &&
    catalog.expiry.approval === 'approved' && catalog.cases.every(k => k.reproducibility === 'public') &&
    result.catalogDigest === digest(bytes) && c.completeness === 'match' && matchesScope(c, catalog) &&
    c.controls.every(x => x.state === 'passed' && !x.withheld && !x.missingEvidence.length) &&
    c.cases.every(x => x.state === 'passed' && x.disclosure === 'public') &&
    ['changed','unknown','unconfirmed','reassess'].every(k => result.drift?.[k]?.length === 0) &&
    dimensions.every(k => result.dimensions?.[k]?.status === 'match')
}
