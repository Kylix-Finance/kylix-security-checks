import { canonical, digest, parseStrict, safePath, unique } from './canonical.mjs'
import { attemptsDigest, validateCoverage } from './catalog.mjs'
import { checkSchema } from './schema.mjs'

export const MAX_MANIFEST = 2 * 1024 * 1024
export const MAX_FILE = 25 * 1024 * 1024
const seconds = time => Date.parse(time) / 1000

// One folder must hold the manifest and every file on any system. Windows sees no difference
// between capital and small letters, drops a dot at the end of a name and keeps some names for devices.
export function checkFolder(paths) {
  const all = ['manifest.json', ...paths.map(safePath)]
  const names = unique(all.map(p => p.toLowerCase()), 'file'), folders = new Map()
  for (const path of all) {
    if (/\.(\/|$)|(^|\/)(con|prn|aux|nul|com\d|lpt\d)(\.|\/|$)/i.test(path)) throw new Error(`Not a portable file name: ${path}`)
    for (let at = path.indexOf('/'); at > 0; at = path.indexOf('/', at + 1)) {
      const folder = path.slice(0, at), key = folder.toLowerCase()
      if (names.has(key)) throw new Error(`${folder} is a file and a folder`)
      if ((folders.get(key) ?? folder) !== folder) throw new Error(`${folder} is spelled in two ways`)
      folders.set(key, folder)
    }
  }
}

// Used by the builder and the verifier, so a run cannot attest a manifest that every reader refuses.
export function checkManifest(manifest, maxDays) {
  checkSchema('manifest', manifest)
  checkFolder(manifest.files.map(f => f.path))
  unique(manifest.release.map(r => r.component), 'component')
  if (Buffer.byteLength(canonical(manifest)) > MAX_MANIFEST) throw new Error('The manifest is too large')
  if (manifest.files.some(f => f.size > MAX_FILE)) throw new Error('A file is too large')
  if ((manifest.sequence === 1) !== (manifest.previousManifestDigest === null)) throw new Error('The previous report is missing')
  if (manifest.run && manifest.run.endBlock < manifest.run.startBlock) throw new Error('The run ends before it starts')
  const age = (seconds(manifest.validUntil) - seconds(manifest.observedAt)) / 86400
  if (!(age > 0 && age <= maxDays)) throw new Error('The validity period is not allowed')
  return manifest
}

// Everything a manifest and its report must agree on. The builder and the verifier both call it, so a run cannot publish what a reader refuses.
export function checkReport(manifest, catalogBytes, resultsBytes) {
  if (digest(catalogBytes) !== manifest.catalogDigest) throw new Error('The scope differs from the one named by the report')
  const scope = parseStrict(catalogBytes), report = parseStrict(resultsBytes)
  if (scope.campaignId !== manifest.campaignId) throw new Error('The scope belongs to another campaign')
  validateCoverage(scope, report, { catalogDigest: manifest.catalogDigest, attempts: manifest.attempts.count, attemptsDigest: manifest.attempts.digest })
  for (const file of report.attempts.flatMap(a => a.files)) {
    if (!manifest.files.some(f => f.path === file.path && f.sha256 === file.sha256 && f.size === file.size)) throw new Error(`${file.path} is used as evidence but not listed`)
  }
  const times = report.attempts.map(a => seconds(a.observedAt))
  if (!(Math.max(...times) <= seconds(manifest.observedAt)) || seconds(manifest.validUntil) > Math.min(...times) + scope.expiry.maxAgeDays * 86400) throw new Error('The validity period does not fit the dates of the checks')
  return { scope, report }
}

// Builds the manifest from the files themselves, so a digest or count can never be typed in by hand.
export function buildManifest({ files, ...facts }) {
  const catalog = parseStrict(files['catalog.json']), report = parseStrict(files['results.json'])
  const manifest = {
    schemaVersion: 1, ...facts, campaignId: catalog.campaignId, catalogDigest: digest(files['catalog.json']),
    attempts: { count: report.attempts.length, digest: attemptsDigest(report) },
    release: [...facts.release].sort((a, b) => (a.component < b.component ? -1 : 1)),
    files: Object.keys(files).sort().map(path => ({ path, size: Buffer.from(files[path]).length, sha256: digest(files[path]) }))
  }
  checkManifest(manifest, catalog.expiry.maxAgeDays)
  checkReport(manifest, files['catalog.json'], files['results.json'])
  return canonical(manifest)
}
