import { digest } from './canonical.mjs'

export const HUB_GENESIS = '68d56f15f85d3136970ec16946040bc1752654e906147f7e43e9d539d7c3de2f'
const FORMAT = /^KYLIX-SEC-V1\|(SCOPE|REPORT)\|([0-9a-f]{64})\|([A-Z0-9-]{1,48})\|([0-9a-f]{64})$/

export function encodePayload({ purpose, genesis, campaignId, digest: value }) {
  const payload = `KYLIX-SEC-V1|${purpose}|${genesis}|${campaignId}|${value}`
  decodePayload(payload)
  return payload
}

export function decodePayload(payload) {
  const match = FORMAT.exec(payload)
  if (!match) throw new Error('Not a KYLIX-SEC-V1 record')
  const [, purpose, genesis, campaignId, value] = match
  if (genesis !== HUB_GENESIS) throw new Error('The record names another chain')
  return { purpose, genesis, campaignId, digest: value }
}

// Bytes of System.remark_with_event, for review before signing. The signer must rebuild them from live metadata.
export function encodeCall(payload) {
  decodePayload(payload)
  const bytes = Buffer.from(payload, 'ascii')
  const length = Buffer.alloc(2)
  length.writeUInt16LE((bytes.length << 2) | 1)
  return `0x0007${length.toString('hex')}${bytes.toString('hex')}`
}

// What a signer needs to compare on the wallet screen. It never signs or submits.
export function handoff({ purpose, campaignId, bytes, publisher, feeCeiling }) {
  const payload = encodePayload({ purpose, genesis: HUB_GENESIS, campaignId, digest: digest(bytes) })
  return { action: `Publish ${purpose} for ${campaignId}`, call: 'System.remark_with_event', publisher, payload, callBytes: encodeCall(payload), feeCeiling }
}
