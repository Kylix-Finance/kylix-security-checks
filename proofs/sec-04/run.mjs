import { accounting } from '../accounting.mjs'

accounting('WithdrawalTest', ['sec-05/Deposit.t.sol', 'sec-04/Withdrawal.t.sol'], [
  'test_withdrawUSDC', 'test_withdrawUSDt', 'test_withdrawDOT', 'test_collateralLimit',
])
