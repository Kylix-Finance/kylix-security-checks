import { fixture } from '../accounting.mjs'
import { reader, urls } from '../hub-usdc.mjs'
import { current, execution, resume, resumed } from '../governance.mjs'

for (const url of urls) await current(reader(url))
await execution(resume, resumed)
fixture('AdministrationTest', ['sec-10/Administration.t.sol'], ['test_poolLimits'])
console.log('PASSED: recorded authorities, completed timelock operation and local pool limit example')
