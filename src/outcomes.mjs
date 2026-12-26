import { unique } from './canonical.mjs'

// Approved loss order: buffer, then protocol reserves, then lenders.
const LAYERS = ['buffer', 'protocol-reserve']
const big = value => {
  if (typeof value !== 'string' || !/^(0|[1-9][0-9]{0,77})$/.test(value)) throw new Error(`Not an integer amount: ${JSON.stringify(value)}`)
  return BigInt(value)
}
const positive = v => (v > 0n ? v : 0n)
const text = v => (v === null ? null : v.toString())

// Adds one list. Any missing amount makes the whole total unknown.
function total(items, label, unknown) {
  if (items === null || items === undefined) { unknown.push(label); return null }
  unique(items.map(i => i.id), label)
  let sum = 0n
  for (const item of items) {
    if (item.amount === null) { unknown.push(`${label}: ${item.id}`); sum = null } else {
      const amount = big(item.amount)
      if (sum !== null) sum += amount
    }
  }
  return sum
}

export function assess({ assetId, decimals, claims, recoveries, costs, reserves }) {
  if (!assetId || !Number.isInteger(decimals) || decimals < 0 || decimals > 36) throw new Error('Invalid asset')
  const unknown = []
  const owed = total(claims, 'claims', unknown)
  const recovered = total(recoveries, 'recoveries', unknown)
  const spent = total(costs, 'costs', unknown)
  if (reserves?.some(r => !LAYERS.includes(r.layer) || typeof r.allocated !== 'boolean')) throw new Error('Unknown reserve layer')
  const layers = LAYERS.map(layer => ({
    layer, amount: total(reserves && reserves.filter(r => r.layer === layer && r.allocated), layer, unknown)
  }))
  if (reserves) unique(reserves.map(r => r.id), 'reserve')
  const gross = [owed, recovered, spent].includes(null) ? null : positive(owed - recovered + spent)
  let left = gross
  const absorbedBy = []
  for (const { layer, amount } of layers) {
    if (left === null || amount === null) { left = null; continue }
    const used = amount < left ? amount : left
    if (used) absorbedBy.push({ party: layer, amount: used.toString() })
    left -= used
  }
  if (left) absorbedBy.push({ party: 'lenders', amount: left.toString() })
  return {
    assetId, decimals,
    grossShortfall: text(gross),
    reservesUsed: left === null ? null : (gross - left).toString(),
    residualShortfall: text(left),
    absorbedBy: left === null ? null : absorbedBy,
    unknown
  }
}

// Converts to one quote currency only after each asset has its own result. Losses round up.
export function aggregate(results, { currency, decimals, prices }) {
  unique(results.map(r => r.assetId), 'asset')
  unique(prices.map(p => p.assetId), 'price')
  const unknown = []
  const sum = field => results.reduce((acc, r) => {
    const quote = prices.find(p => p.assetId === r.assetId)
    if (!quote || r[field] === null) {
      unknown.push(`${r.assetId}: ${quote ? field : 'price'}`)
      return null
    }
    const numerator = big(r[field]) * big(quote.price) * 10n ** BigInt(decimals)
    const denominator = 10n ** BigInt(r.decimals + quote.priceDecimals)
    return acc === null ? null : acc + (numerator + denominator - 1n) / denominator
  }, 0n)
  const grossShortfall = text(sum('grossShortfall'))
  const residualShortfall = text(sum('residualShortfall'))
  return { currency, decimals, grossShortfall, residualShortfall, unknown: [...new Set(unknown)], native: results }
}
