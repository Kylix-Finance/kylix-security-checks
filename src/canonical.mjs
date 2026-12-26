import { sha256 } from '@noble/hashes/sha2.js'
import { bytesToHex, utf8ToBytes } from '@noble/hashes/utils.js'

// Integers beyond the safe range travel as decimal strings, so plain numbers must be safe integers.
export function canonical(value) {
  const write = v => {
    if (v === null || typeof v === 'boolean' || typeof v === 'string') return JSON.stringify(v)
    if (typeof v === 'number') {
      if (!Number.isSafeInteger(v)) throw new Error('Only safe integers are allowed; use a decimal string')
      return String(v)
    }
    if (Array.isArray(v)) return `[${v.map(write).join(',')}]`
    if (typeof v === 'object' && Object.getPrototypeOf(v) === Object.prototype) {
      return `{${Object.keys(v).sort().map(k => `${JSON.stringify(k)}:${write(v[k])}`).join(',')}}`
    }
    throw new Error(`Unsupported value of type ${typeof v}`)
  }
  return write(value) + '\n'
}

// Also runs in a browser, so it does not use Node's own crypto.
export const digest = bytes => bytesToHex(sha256(typeof bytes === 'string' ? utf8ToBytes(bytes) : new Uint8Array(bytes)))

export const byId = (a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)

export function unique(values, label) {
  const seen = new Set()
  for (const v of values) {
    if (seen.has(v)) throw new Error(`Duplicate ${label}: ${v}`)
    seen.add(v)
  }
  return seen
}

// JSON.parse keeps the last of two equal keys, which would let two readers see different records.
export function parseStrict(input) {
  const text = typeof input === 'string' ? input : new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(input)
  const value = JSON.parse(text)
  const token = /"(?:[^"\\]|\\.)*"|[{}[\],:]/g
  const stack = []
  let match
  while ((match = token.exec(text))) {
    const t = match[0]
    const top = stack.at(-1)
    if (t === '{') stack.push({ keys: new Set(), key: true })
    else if (t === '[') stack.push({})
    else if (t === '}' || t === ']') stack.pop()
    else if (t === ',') { if (top.keys) top.key = true }
    else if (t === ':') top.key = false
    else if (top?.keys && top.key) {
      const key = JSON.parse(t)
      if (top.keys.has(key)) throw new Error(`Duplicate key: ${key}`)
      if (key === '__proto__') throw new Error('Forbidden key')
      top.keys.add(key)
    }
  }
  canonical(value)
  return value
}

export function safePath(path) {
  if (typeof path !== 'string' || !/^[A-Za-z0-9_-][A-Za-z0-9._-]*(\/[A-Za-z0-9_-][A-Za-z0-9._-]*)*$/.test(path) || path.length > 200) {
    throw new Error(`Unsafe path: ${JSON.stringify(path)}`)
  }
  return path
}
