import { fixture } from '../accounting.mjs'

fixture('RepaymentTest', ['sec-05/Deposit.t.sol', 'sec-06/Repayment.t.sol'], [
  'test_repayments', 'test_dotRefund',
])
console.log('PASSED: local SEC-06 example only. Finalized loan evidence remains open.')
