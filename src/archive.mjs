import { existsSync, mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { canonical, digest, parseStrict } from './canonical.mjs'
import { append, checkHistory, entryDigest } from './history.mjs'

const blob = (dir, sha) => {
  if (!/^[0-9a-f]{64}$/.test(sha)) throw new Error('Invalid digest')
  return join(dir, 'blobs', sha)
}
// The stored bytes, or null when they are absent, unreadable or altered.
const intact = (dir, sha) => {
  try { const bytes = readFileSync(blob(dir, sha)); return digest(bytes) === sha ? bytes : null } catch { return null }
}
const replace = (path, bytes) => { writeFileSync(`${path}.partial`, bytes, { flush: true }); renameSync(`${path}.partial`, path) }

export const readIndex = dir => (existsSync(join(dir, 'index.json')) ? parseStrict(readFileSync(join(dir, 'index.json'))) : { schemaVersion: 1, entries: [] })

// Stores every file under its own digest. This changes nothing a reader sees as published.
export function stage(dir, files, write = replace) {
  mkdirSync(join(dir, 'blobs'), { recursive: true })
  return files.map(bytes => {
    const sha = digest(bytes)
    if (!intact(dir, sha)) write(blob(dir, sha), bytes)
    if (!intact(dir, sha)) throw new Error(`Stored file ${sha} is damaged`)
    return sha
  }).sort()
}

// Adds the entry last, in one step, so an interrupted run leaves the previous release current.
// A scope or report needs `receipt`, the verified result of its finalized Hub record.
export function publish(dir, entry, files, { receipt = null, write = replace } = {}) {
  const stored = stage(dir, files, write)
  return locked(dir, () => {
    if (entry.artifact) {
      const purpose = { scope: 'SCOPE', report: 'REPORT' }[entry.kind]
      if (receipt?.status !== 'match' || receipt.record.purpose !== purpose || receipt.record.digest !== entry.artifact || receipt.record.campaignId !== entry.campaignId) throw new Error('The finalized Hub record for this entry is not verified')
    }
    const absent = unlisted(dir, { ...entry, files: stored })
    if (absent.length) throw new Error(`Files are missing: ${absent.join(', ')}`)
    const index = readIndex(dir)
    const last = index.entries.at(-1)
    if (last && canonical({ ...last, sequence: 0, previous: null }) === canonical({ ...entry, files: stored, sequence: 0, previous: null })) return index
    const next = append(index, { ...entry, files: stored })
    write(join(dir, 'index.json'), canonical(next))
    return next
  })
}

// Only one process may change an index. The lock file tells the next one to wait.
function locked(dir, change) {
  const lock = join(dir, 'index.lock')
  try { writeFileSync(lock, String(process.pid), { flag: 'wx' }) } catch (error) {
    throw error.code === 'EEXIST' ? new Error(`Another publication holds ${lock}. Remove it only if no publication is running`) : error
  }
  try { return change() } finally { unlinkSync(lock) }
}

// Digests that an entry needs but does not list: its own artifact, and every file its manifest names.
function unlisted(dir, entry) {
  if (!entry.artifact) return []
  if (!entry.files.includes(entry.artifact)) return [entry.artifact]
  if (entry.kind !== 'report') return []
  const manifest = parseStrict(readFileSync(blob(dir, entry.artifact)))
  if (manifest.reportId !== entry.reportId || manifest.campaignId !== entry.campaignId || !Array.isArray(manifest.files) || !manifest.files.length) throw new Error('The manifest belongs to another report')
  return manifest.files.map(f => f.sha256).filter(sha => !entry.files.includes(sha))
}

// Reads every file named by the index and checks it. Problems are listed, never skipped.
export function audit(dir, trustedHead = null) {
  const index = readIndex(dir)
  const history = checkHistory(index, trustedHead)
  const problems = []
  for (const sha of new Set(index.entries.flatMap(e => e.files))) {
    if (!existsSync(blob(dir, sha))) problems.push({ digest: sha, problem: 'missing' })
    else if (!intact(dir, sha)) problems.push({ digest: sha, problem: 'damaged' })
  }
  for (const entry of index.entries) {
    if (problems.some(p => p.digest === entry.artifact)) continue
    try { for (const sha of unlisted(dir, entry)) problems.push({ digest: sha, problem: 'not listed' }) } catch { problems.push({ digest: entry.artifact, problem: 'not the manifest of this report' }) }
  }
  return { history, problems }
}

// Rebuilds a complete archive from several copies. Each file is taken from the first copy that has it intact.
export function restore(copies, target, trustedHead) {
  if (!trustedHead) throw new Error('A restore needs a checkpoint kept outside the copies')
  const indexes = copies.map(dir => { try { const index = readIndex(dir); return checkHistory(index, trustedHead).freshness.status === 'match' ? index : null } catch { return null } }).filter(Boolean)
  if (!indexes.length) throw new Error('No copy matches the checkpoint')
  // The longest history wins, so a later withdrawal is never lost. Copies that disagree need a newer checkpoint.
  const index = indexes.reduce((a, b) => (b.entries.length > a.entries.length ? b : a))
  for (const { entries } of indexes) {
    if (entryDigest(entries.at(-1)) !== entryDigest(index.entries[entries.length - 1])) throw new Error('The copies disagree after the checkpoint. A newer checkpoint is needed')
  }
  mkdirSync(join(target, 'blobs'), { recursive: true })
  return locked(target, () => {
    if (existsSync(join(target, 'index.json'))) throw new Error('The target already holds an archive')
    for (const sha of new Set(index.entries.flatMap(e => e.files))) {
      const found = copies.map(dir => intact(dir, sha)).find(Boolean)
      if (!found) throw new Error(`No intact copy of ${sha}`)
      replace(blob(target, sha), found)
    }
    const absent = index.entries.flatMap(entry => unlisted(target, entry))
    if (absent.length) throw new Error(`The history does not list ${absent.join(', ')}`)
    replace(join(target, 'index.json'), canonical(index))
    return audit(target, trustedHead)
  })
}

export { entryDigest }
