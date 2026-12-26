import { Metadata, TypeRegistry } from '@polkadot/types'
import { blake2AsHex, decodeAddress, encodeAddress, signatureVerify } from '@polkadot/util-crypto'
import { decodePayload, HUB_GENESIS } from './anchor.mjs'

const EVENTS = '0x26aa394eea5630e07c48ae0c9558cef780d41e5e16056765bc8461851072c9d7'
const bare = hex => hex.replace(/^0x/, '')
const same = (a, b) => bare(encodeHex(a)) === bare(encodeHex(b))
const encodeHex = address => Buffer.from(decodeAddress(address)).toString('hex')

// Reads everything needed to check one record. All values come from the RPC the reader chose.
export async function collect(rpc, { blockHash, extrinsicIndex }) {
  const header = await rpc('chain_getHeader', [blockHash])
  const number = parseInt(header.number, 16)
  // Finality first. A hash read before it could belong to a block that was replaced meanwhile.
  const finalized = await rpc('chain_getHeader', [await rpc('chain_getFinalizedHead')])
  const [genesis, canonicalHash, block, events, metadata, runtime] = await Promise.all([
    rpc('chain_getBlockHash', [0]), rpc('chain_getBlockHash', [number]),
    rpc('chain_getBlock', [blockHash]), rpc('state_getStorage', [EVENTS, blockHash]),
    // The runtime that executed a block is the one stored in its parent.
    rpc('state_getMetadata', [header.parentHash]), rpc('state_getRuntimeVersion', [header.parentHash])
  ])
  const extrinsic = block.block.extrinsics[extrinsicIndex]
  if (!extrinsic) throw new Error('No such transaction in the block')
  const bundle = {
    genesis, blockHash, header, canonicalHash, finalizedNumber: parseInt(finalized.number, 16), extrinsicIndex, extrinsic, events, metadata,
    specVersion: runtime.specVersion, transactionVersion: runtime.transactionVersion, eraBlockHash: null
  }
  const { tx } = decode(bundle)
  if (tx.isSigned && tx.era.isMortalEra) bundle.eraBlockHash = await rpc('chain_getBlockHash', [tx.era.asMortalEra.birth(number - 1)])
  return bundle
}

function decode(bundle) {
  const registry = new TypeRegistry()
  const quiet = console.warn
  console.warn = () => {} // the library reports empty extensions it does not name
  let metadata
  try {
    metadata = new Metadata(registry, bundle.metadata)
    registry.setMetadata(metadata)
  } finally { console.warn = quiet }
  // The library loses what an extension signs when it converts to a newer version, so read the original.
  if (metadata.version !== 14) throw new Error(`Unsupported metadata version ${metadata.version}`)
  const extensions = metadata.asV14.extrinsic.signedExtensions
  const known = new Set(['CheckMortality', 'CheckNonce', 'ChargeAssetTxPayment', 'CheckMetadataHash', 'CheckNonZeroSender', 'CheckSpecVersion', 'CheckTxVersion', 'CheckGenesis', 'CheckWeight', 'PrevalidateAttests'])
  for (const e of extensions) {
    const empty = type => registry.createType(registry.createLookupType(type)).encodedLength === 0
    if (!known.has(e.identifier.toString()) && !(empty(e.type) && empty(e.additionalSigned))) throw new Error(`Unsupported transaction extension ${e.identifier}`)
  }
  const tx = registry.createType('Extrinsic', bundle.extrinsic)
  if (tx.toHex() !== bundle.extrinsic) throw new Error('The transaction does not decode exactly')
  return { registry, tx }
}

function signatureMatches(registry, tx, bundle) {
  const era = tx.era.isMortalEra ? bundle.eraBlockHash : bundle.genesis
  if (!era) return null
  const payload = registry.createType('ExtrinsicPayload', {
    method: tx.method.toHex(), era: tx.era.toHex(), nonce: tx.nonce.toHex(), tip: tx.tip.toHex(),
    assetId: tx.assetId?.isSome ? tx.assetId.toHex() : null, mode: tx.mode?.toNumber() ?? 0,
    metadataHash: tx.metadataHash?.isSome ? tx.metadataHash.unwrap().toHex() : null,
    specVersion: bundle.specVersion, transactionVersion: bundle.transactionVersion, genesisHash: bundle.genesis, blockHash: era
  }, { version: tx.version & 0x7f })
  const full = payload.toU8a({ method: true })
  const signed = full.length > 256 ? Buffer.from(bare(blake2AsHex(full)), 'hex') : full
  return signatureVerify(signed, tx.signature.toU8a(), tx.signer.toString()).isValid
}

// policy.publishers is shipped with the verifier, never read from the evidence being checked.
export function verifyReceipt(bundle, policy, expected) {
  const result = { status: 'match', reason: null, block: null }
  const fail = (reason, status = 'mismatch') => ({ ...result, status, reason })
  if (bare(bundle.genesis) !== HUB_GENESIS || policy.genesis !== HUB_GENESIS) return fail('Another chain')
  const number = parseInt(bundle.header.number, 16)
  result.block = { number, hash: bundle.blockHash, extrinsicIndex: bundle.extrinsicIndex }
  if (bundle.canonicalHash !== bundle.blockHash) return fail('The block is not on the canonical chain')
  if (!Number.isSafeInteger(bundle.finalizedNumber) || number > bundle.finalizedNumber) return fail('The block is not finalized', 'unknown')
  let registry, tx, events
  try {
    ({ registry, tx } = decode(bundle))
    if (registry.createType('Header', bundle.header).hash.toHex() !== bundle.blockHash) return fail('The block header does not match its hash')
    events = registry.createType('Vec<EventRecord>', bundle.events)
    if (events.toHex() !== bundle.events) return fail('The events do not decode exactly')
  } catch (error) { return fail(error.message) }
  if (!tx.isSigned || tx.method.section !== 'system' || tx.method.method !== 'remarkWithEvent') return fail('The transaction is not a direct signed remark')
  const signer = tx.signer.toString()
  const publisher = policy.publishers.find(p => same(p.account, signer) && number >= p.fromBlock && (p.untilBlock === null || number <= p.untilBlock))
  if (!publisher) return fail('The signer is not an approved publisher at this block')
  if (tx.mode?.toNumber()) return fail('The wallet signed with a metadata hash, which this version cannot check', 'unknown')
  const signature = signatureMatches(registry, tx, bundle)
  if (signature === null) return fail('The signature cannot be checked', 'unknown')
  if (!signature) return fail('The signature is not valid')
  const own = events.filter(e => e.phase.isApplyExtrinsic && e.phase.asApplyExtrinsic.toNumber() === bundle.extrinsicIndex).map(e => e.event)
  const named = method => own.filter(e => e.section === 'system' && e.method === method)
  if (named('ExtrinsicSuccess').length !== 1 || named('ExtrinsicFailed').length) return fail('The transaction did not succeed')
  const bytes = tx.method.args[0].toU8a(true)
  const remarks = named('Remarked')
  if (remarks.length !== 1 || !same(remarks[0].data[0].toString(), signer) || remarks[0].data[1].toHex() !== blake2AsHex(bytes)) return fail('The remark event does not match')
  let record
  try { record = decodePayload(Buffer.from(bytes).toString('latin1')) } catch (error) { return fail(error.message) }
  for (const key of ['purpose', 'campaignId', 'digest']) if (record[key] !== expected[key]) return fail(`The record has another ${key}`)
  return { ...result, record, publisher: encodeAddress(decodeAddress(signer), 0), extrinsicHash: bare(blake2AsHex(bundle.extrinsic)), metadataDigest: bare(blake2AsHex(bundle.metadata)) }
}

// The scope must be final before the run starts, and the report must come after it ends.
// `run` holds the finalized blocks the workflow read itself. It counts only when attested.
export function verifyOrder(scope, report, run) {
  if (scope.status !== 'match' || report.status !== 'match') return { status: 'unknown', reason: 'Both records must be verified first' }
  if (scope.record.purpose !== 'SCOPE' || report.record.purpose !== 'REPORT') return { status: 'mismatch', reason: 'Wrong record purpose' }
  if (scope.record.campaignId !== report.record.campaignId) return { status: 'mismatch', reason: 'The records name different campaigns' }
  if (!Number.isSafeInteger(run?.startBlock) || !Number.isSafeInteger(run?.endBlock)) return { status: 'unknown', reason: 'No attested start and end block for the run' }
  if (scope.block.number > run.startBlock) return { status: 'mismatch', reason: 'The scope was published after the run started' }
  if (report.block.number <= run.endBlock) return { status: 'mismatch', reason: 'The report was published before the run ended' }
  return { status: 'match', reason: null }
}
