// SPDX-License-Identifier: Apache-2.0
pragma solidity 0.8.38;

import { DepositTest } from "./Deposit.t.sol";
import { Kylix } from "./Kylix.sol";

contract InterestTest is DepositTest {
    function projection(uint256 elapsed) private view {
        Kylix.Projection memory p = core.projectPool(USDC);
        require(p.observedAt == p.stored.accruedAt + elapsed, "elapsed time");
        require(p.stored.borrowIndex == 1e18 && p.stored.debtShares == 30e6 * 1e18, "starting debt");
        uint256 annual = p.sampledRate;
        if (elapsed != 0) require(annual >= 30e15 && annual <= 800e15, "annual rate");
        uint256 x = annual * elapsed * 1e18 / 31_557_600;
        uint256 factor = Q;
        uint256 term = Q;
        for (uint256 i = 1; i <= 16; i++) {
            term = term * x / Q / i;
            factor += term;
        }
        uint256 index = factor / 1e18;
        uint256 actual = p.projected.borrowIndex;
        uint256 delta = actual > index ? actual - index : index - actual;
        require(delta <= 2 + index / 5e17, "interest index");
        uint256 balance = (30e6 * factor + Q - 1) / Q;
        uint256 earned = balance - 30e6;
        require(p.projected.debtShares == p.stored.debtShares, "debt shares");
        require((p.projected.debtShares * actual + Q - 1) / Q == balance && p.interest == earned, "interest amount");
        require(p.projected.reserves - p.stored.reserves == earned / 10, "reserve rounding");
    }

    function test_elapsedInterest() public {
        deposit(USDC, people[1], 100e6);
        deposit(USDT, people[0], 100e6);
        vm.prank(people[0]);
        core.borrow(USDC, 30e6, type(uint256).max, "", block.timestamp);
        uint256 start = vm.getBlockTimestamp();
        projection(0);
        vm.warp(start + 1 hours);
        projection(1 hours);
        vm.warp(start + 1 days);
        projection(1 days);
    }
}
