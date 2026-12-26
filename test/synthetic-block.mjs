import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { Metadata, TypeRegistry } from '@polkadot/types'
import { blake2AsHex, cryptoWaitReady } from '@polkadot/util-crypto'
import { Keyring } from '@polkadot/keyring'

await cryptoWaitReady()
export const real = JSON.parse(gunzipSync(readFileSync(new URL('../vectors/hub/remark-24769626.json.gz', import.meta.url))))
const registry = new TypeRegistry()
const warn = console.warn; console.warn = () => {}
const metadata = new Metadata(registry, real.metadata); registry.setMetadata(metadata)
console.warn = warn
const ring = new Keyring({ type: 'sr25519', ss58Format: 0 })
export const alice = ring.addFromUri('//Alice'), bob = ring.addFromUri('//Bob')
export const policy = { genesis: real.genesis.slice(2), publishers: [{ account: alice.address, fromBlock: 1000, untilBlock: null }] }

const system = metadata.asLatest.pallets.find(p => p.name.toString() === 'System')
const eventIndex = name => registry.lookup.getSiType(system.events.unwrap().type).def.asVariant.variants.find(v => v.name.toString() === name).index.toNumber()
const u32 = n => { const b = Buffer.alloc(4); b.writeUInt32LE(n); return b.toString('hex') }
const compact = n => Buffer.from(registry.createType('Compact<u32>', n).toU8a()).toString('hex')

// Builds a block-shaped bundle with real runtime metadata and a development key. Nothing is sent anywhere.
export function bundleFor(payload, { signer = alice, number = 2000, index = 2, success = true, call = 'remark_with_event', eventHash = null, eventSender = signer, mode = 0 } = {}) {
  const bytes = Buffer.from(payload, 'latin1').toString('hex')
  const method = registry.createType('Call', `0x00${call === 'remark' ? '00' : '07'}${compact(payload.length)}${bytes}`)
  const options = { mode, metadataHash: mode ? `0x${'7'.repeat(64)}` : null, blockHash: real.genesis, genesisHash: real.genesis, era: '0x00', nonce: 0, tip: 0, runtimeVersion: { specVersion: real.specVersion, transactionVersion: real.transactionVersion } }
  const tx = registry.createType('Extrinsic', { method }, { version: 4 }).sign(signer, options)
  const remarkHash = eventHash ?? blake2AsHex(Buffer.from(payload, 'latin1')).slice(2)
  const record = (name, data) => `00${u32(index)}00${eventIndex(name).toString(16).padStart(2, '0')}${data}00`
  const list = [record('Remarked', Buffer.from(eventSender.publicKey).toString('hex') + remarkHash)]
  // dispatch info: zero weight, normal class, paid. A failure carries BadOrigin first.
  list.push(success ? record('ExtrinsicSuccess', '00000000') : record('ExtrinsicFailed', '0200000000'))
  const header = { parentHash: real.header.parentHash, number: `0x${number.toString(16)}`, stateRoot: real.header.stateRoot, extrinsicsRoot: real.header.extrinsicsRoot, digest: { logs: [] } }
  const blockHash = registry.createType('Header', header).hash.toHex()
  return { ...real, header, blockHash, canonicalHash: blockHash, finalizedNumber: 5000, extrinsicIndex: index, extrinsic: tx.toHex(), events: `0x${compact(list.length)}${list.join('')}`, eraBlockHash: null }
}
