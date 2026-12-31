// The newest block. A server that is behind a block already seen cannot give the end of the run.
export async function newestBlock(rpc, seen, { attempts = 10, pause = 3000 } = {}) {
  for (let attempt = 1; ; attempt++) {
    const answer = await rpc('eth_blockNumber')
    if (typeof answer !== 'string' || !/^0x[0-9a-f]+$/.test(answer) || !Number.isSafeInteger(Number(answer))) throw new Error('Could not read the newest Hub block')
    if (Number(answer) >= seen) return Number(answer)
    if (attempt === attempts) throw new Error('The newest Hub block is older than one already read')
    await new Promise(done => setTimeout(done, pause))
  }
}

// Hub's version at one block. The public address has several servers behind it, and one of them may not have the newest block yet.
// Only a block that is not known yet is asked again. Any other error or answer counts.
export async function runtimeAt(hub, block, { attempts = 10, pause = 3000 } = {}) {
  let first = null
  for (let attempt = 1; ; attempt++) {
    const hash = await hub('chain_getBlockHash', [block])
    if (hash !== null) {
      if (typeof hash !== 'string' || !/^0x[0-9a-f]{64}$/.test(hash)) throw new Error('Could not find the Hub block')
      first ??= hash
      if (hash !== first) throw new Error('Two servers name different Hub blocks at the same height')
      try { return await hub('state_getRuntimeVersion', [hash]) } catch (error) {
        if (!/unknown Block/i.test(error.message)) throw error
      }
    }
    if (attempt === attempts) throw new Error('Could not find the Hub block')
    await new Promise(done => setTimeout(done, pause))
  }
}
