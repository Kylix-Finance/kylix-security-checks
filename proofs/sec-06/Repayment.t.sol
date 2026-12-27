// SPDX-License-Identifier: Apache-2.0
pragma solidity 0.8.38;

import { DepositTest } from "./Deposit.t.sol";
import { Kylix, Token } from "./Kylix.sol";

contract RepaymentTest is DepositTest {
    function settle(address asset, uint256 offer, uint256 expected, bool all) private {
        address owner = people[0];
        Snapshot memory prior = snapshot(asset, owner);
        uint256 beforeShares = core.getPosition(owner, asset).debtShares;
        uint256 value = asset == DOT ? offer : 0;
        vm.prank(owner);
        (uint256 paid, uint256 burned) = all
            ? core.repayAll{value: value}(asset, offer, block.timestamp)
            : core.repay(asset, offer, block.timestamp);
        Snapshot memory current = snapshot(asset, owner);
        require(paid == expected && burned == expected * 1e18, "receipt");
        require(prior.wallet - current.wallet == expected && current.held - prior.held == expected, "net transfer");
        require(current.cash - prior.cash == expected, "pool cash");
        uint256 remaining = beforeShares - burned;
        (,,, Kylix.Ledger memory ledger,) = core.getPool(asset);
        require(core.getPosition(owner, asset).debtShares == remaining && ledger.debtShares == remaining, "debt");
        require(all == (remaining == 0), "closing balance");
    }

    function test_repayments() public {
        deposit(USDT, people[0], 100e6);
        deposit(USDC, people[1], 100e6);
        vm.prank(people[0]);
        core.borrow(USDC, 30e6, type(uint256).max, "", block.timestamp);
        Token(USDC).mint(people[0], 5e6);
        settle(USDC, 10e6, 10e6, false);
        settle(USDC, 25e6, 20e6, true);
    }

    function test_dotRefund() public {
        deposit(USDT, people[0], 100e6);
        deposit(DOT, people[1], 100e18);
        vm.prank(people[0]);
        core.borrow(DOT, 30e18, type(uint256).max, "", block.timestamp);
        vm.deal(people[0], people[0].balance + 5e18);
        settle(DOT, 35e18, 30e18, true);
    }
}
