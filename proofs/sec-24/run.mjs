import { strict as assert } from 'node:assert'
import { fixture } from '../accounting.mjs'
import { reader, urls, word } from '../hub-usdc.mjs'
import { current, execution, resume, resumed, pause } from '../governance.mjs'

const reopen = {
  height: 24220729,
  native: '0x3f47c6a992fa6295bbcd57449ebf68299cd8872825a3c25b259afb3a207af6c2',
  tx: '0x676b8b63604edef481201638e9a2bfac111d0e3a91e62cfd71b375a5136b0ea6',
  evm: '0x04b810241a72eba74883f1cbc49f2c96b364ab42d0b0eb2a652538bd1e11cc20',
  operation: '0xbdefb2ffd479a0f6f7638d2ef8ffb04d47fad99a5b70a81b220d6db89f858ed8',
  method: 'reopen(uint64,bytes32)',
}
for (const url of urls) await current(reader(url))
await execution(reopen, async (read, previous, at) => {
  assert.equal(await pause(read, previous), '0x' + word(2), 'halted')
  assert.equal(await pause(read, at), '0x' + word(1), 'risk paused')
})
await execution(resume, resumed)
fixture('EmergencyTest', ['sec-05/Deposit.t.sol', 'sec-24/Emergency.t.sol'], ['test_riskPause', 'test_haltAndReopen'])
console.log('PASSED: two historical recovery operations and local borrowing and repayment examples')
