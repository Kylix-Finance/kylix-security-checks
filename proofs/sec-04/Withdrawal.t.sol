// SPDX-License-Identifier: Apache-2.0
pragma solidity 0.8.38;

import { DepositTest } from "./Deposit.t.sol";

contract WithdrawalTest is DepositTest {
    function payout(address asset, uint256 amount, bool all) private {
        address owner = people[0];
        Snapshot memory prior = snapshot(asset, owner);
        uint256 expected = (amount * Q + prior.index - 1) / prior.index;
        uint256 burned;
        vm.prank(owner);
        if (all) {
            uint256 paid;
            (paid, burned) = core.withdrawAll(asset, amount, block.timestamp, "");
            require(paid == amount && expected == prior.accountShares, "full payout");
        } else {
            burned = core.withdraw(asset, amount, block.timestamp, "");
        }
        Snapshot memory current = snapshot(asset, owner);
        require(current.wallet - prior.wallet == amount, "wallet credit");
        require(prior.held - current.held == amount, "amount sent");
        require(prior.cash - current.cash == amount, "cash debit");
        require(current.index == prior.index, "unexpected index change");
        require(burned == expected, "burned shares");
        require(prior.accountShares - current.accountShares == expected, "withdrawer shares");
        require(prior.totalShares - current.totalShares == expected, "pool shares");
    }

    function withdrawals(address asset, uint256 minimum) private {
        deposit(asset, people[0], minimum * 11);
        payout(asset, minimum, false);
        payout(asset, minimum * 10, true);
    }

    function test_withdrawUSDC() public { withdrawals(USDC, 10_000); }
    function test_withdrawUSDt() public { withdrawals(USDT, 10_000); }
    function test_withdrawDOT() public { withdrawals(DOT, 1e16); }

    function test_collateralLimit() public {
        address owner = people[0];
        deposit(USDT, people[1], 100e6);
        deposit(USDC, owner, 100e6);
        vm.prank(owner);
        core.borrow(USDT, 30e6, type(uint256).max, "", block.timestamp);
        // At one dollar per token, 50 USDC still backs 37.50 USD of debt.
        payout(USDC, 50e6, false);
        Snapshot memory prior = snapshot(USDC, owner);
        uint256 debt = core.getPosition(owner, USDT).debtShares;
        require(debt != 0 && core.accountRisk(owner, "").borrowLimit == 375e17, "remaining collateral");
        // Taking another 20 would leave 30 USDC, which backs only 22.50 USD.
        vm.prank(owner);
        (bool ok, bytes memory reason) = address(core).call(abi.encodeCall(core.withdraw, (USDC, 20e6, block.timestamp, "")));
        bytes memory expected = abi.encodeWithSignature("Unhealthy(uint256,uint256)", 30e18, 225e17);
        require(!ok && keccak256(reason) == keccak256(expected), "wrong collateral refusal");
        require(keccak256(abi.encode(prior)) == keccak256(abi.encode(snapshot(USDC, owner))), "withdrawal changed balances");
        require(core.getPosition(owner, USDT).debtShares == debt, "withdrawal changed debt");
    }
}
