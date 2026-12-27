import { fixture } from '../accounting.mjs'

fixture('InterestTest', ['sec-05/Deposit.t.sol', 'sec-17/Interest.t.sol'], [
  'test_elapsedInterest',
])
console.log('PASSED: local SEC-17 example only. Finalized loan evidence remains open.')
