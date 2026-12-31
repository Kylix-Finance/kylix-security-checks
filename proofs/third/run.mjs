import { fixture } from '../accounting.mjs'
fixture('ActionsTest', ['sec-05/Deposit.t.sol', 'sec-04/Withdrawal.t.sol', 'third/Actions.t.sol'],
  ['test_valuation', 'test_priceRecovery', 'test_liquidation', 'test_rejectedTransfer', 'test_allowances', 'test_movements', 'test_otherDepositor'])
console.log('PASSED: local examples on finalized code with invented prices, token doubles and open caps')
