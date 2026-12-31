import { digest } from './canonical.mjs'
import { rpcSource } from './rpc.mjs'

// Reads every listed value at one finalized block. A failed read stays unknown and never becomes a match.
export async function snapshot(rpc, { chainId, reads }) {
  if (BigInt(await rpc('eth_chainId')) !== BigInt(chainId)) throw new Error('This RPC serves another chain')
  const block = await rpc('eth_getBlockByNumber', ['finalized', false])
  const at = block?.number, height = Number(at), observedAt = Number(block?.timestamp)
  if (!/^0x[0-9a-f]+$/.test(at) || !Number.isSafeInteger(height) || !Number.isSafeInteger(observedAt) || observedAt <= 0 || !block.hash) throw new Error('The RPC returned an incomplete block')
  const components = {}
  // Two values can come from one answer, such as the limits and the risk settings of a pool. Ask once, so they cannot come from two different answers.
  const answers = new Map()
  const once = (method, params) => {
    const key = JSON.stringify([method, params])
    if (!answers.has(key)) answers.set(key, rpc(method, params))
    return answers.get(key)
  }
  await inGroups(reads, 6, async read => {
    try { components[read.component] = { category: read.category, value: await value(once, read, at) } } catch { components[read.component] = { category: read.category, value: null } }
  })
  const again = await rpc('eth_getBlockByNumber', [at, false])
  if (again?.hash !== block.hash) throw new Error('The finalized block changed during the read')
  return { block: height, blockHash: block.hash, observedAt, components }
}

async function value(rpc, read, at) {
  if (read.kind === 'code') {
    const code = await rpc('eth_getCode', [read.address, at])
    return code && code !== '0x' ? digest(Buffer.from(code.slice(2), 'hex')) : null
  }
  if (read.kind === 'storage') return rpc('eth_getStorageAt', [read.address, read.slot, at])
  const data = await rpc('eth_call', [{ to: read.address, data: read.data }, at])
  if (!/^0x([0-9a-f]{64})+$/.test(data)) return null
  if (!read.words) return data
  const [start, count] = read.words
  const part = data.slice(2 + start * 64, 2 + (start + count) * 64)
  return part.length === count * 64 ? `0x${part}` : null
}

async function inGroups(items, size, run) {
  const queue = [...items]
  await Promise.all(Array.from({ length: size }, async () => { while (queue.length) await run(queue.shift()) }))
}

// `release` is the list recorded in the report. Only controls that depend on a changed part are affected.
export function compareDeployment(release, live, catalog) {
  const changed = [], unknown = []
  for (const { component, category, value: assessed } of release) {
    const now = live?.components[component]
    // The category comes from this verifier's policy. A report that names another one leaves both open.
    const parts = [...new Set([category, now?.category ?? category])].map(c => ({ component, category: c }))
    if (!now || now.value === null) unknown.push(...parts)
    else if (now.value !== assessed) changed.push(...parts)
    else if (parts.length > 1) unknown.push(...parts)
  }
  for (const [component, { category }] of Object.entries(live?.components ?? {})) {
    if (!release.some(r => r.component === component)) unknown.push({ component, category })
  }
  const covered = new Set(release.map(r => r.category))
  const affected = categories => catalog.controls.filter(c => c.dependencies.some(d => categories.has(d))).map(c => c.id)
  return {
    changed, unknown,
    reassess: affected(new Set(changed.map(c => c.category))),
    unconfirmed: catalog.controls.filter(c => c.dependencies.some(d => !covered.has(d) || unknown.some(u => u.category === d))).map(c => c.id)
  }
}

export const deploymentFrom = (url, policy) => snapshot(rpcSource(url), policy)
