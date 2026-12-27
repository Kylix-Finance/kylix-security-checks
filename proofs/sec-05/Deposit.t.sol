// SPDX-License-Identifier: Apache-2.0
pragma solidity 0.8.38;

import { RoundingTest } from "./Rounding.t.sol";
import { Kylix, Token } from "./Kylix.sol";

contract DepositTest is RoundingTest {
    struct Snapshot {
        uint256 wallet;
        uint256 held;
        uint256 cash;
        uint256 accountShares;
        uint256 totalShares;
        uint256 index;
    }

    function snapshot(address asset, address who) internal view returns (Snapshot memory s) {
        (,,, Kylix.Ledger memory l,) = core.getPool(asset);
        s.wallet = asset == DOT ? who.balance : Token(asset).balanceOf(who);
        s.held = asset == DOT ? address(core).balance : Token(asset).balanceOf(address(core));
        s.cash = l.cash;
        s.accountShares = core.getPosition(who, asset).depositShares;
        s.totalShares = l.supplyShares;
        s.index = l.supplyIndex;
    }

    function deposit(address asset, address who, uint256 amount) internal {
        if (asset == DOT) vm.deal(who, who.balance + amount);
        else Token(asset).mint(who, amount);
        Snapshot memory prior = snapshot(asset, who);
        uint256 expected = amount * Q / prior.index;
        vm.prank(who);
        uint256 issued = core.supply{value: asset == DOT ? amount : 0}(asset, amount, 1, block.timestamp);
        Snapshot memory after_ = snapshot(asset, who);
        require(prior.wallet - after_.wallet == amount, "depositor debit");
        require(after_.held - prior.held == amount, "amount received");
        require(after_.cash - prior.cash == amount, "cash credit");
        require(after_.index == prior.index, "unexpected index change");
        require(issued == expected, "issued shares");
        require(after_.accountShares - prior.accountShares == expected, "depositor shares");
        require(after_.totalShares - prior.totalShares == expected, "pool shares");
    }

    function deposits(address asset, uint256 minimum, uint256 unit) private {
        deposit(asset, people[0], minimum);
        deposit(asset, people[1], 10 * minimum);
        uint256 other = snapshot(asset, people[1]).accountShares;
        deposit(asset, people[0], 17 * minimum + unit);
        require(snapshot(asset, people[1]).accountShares == other, "other depositor");
    }

    function test_depositUSDC() public { deposits(USDC, 10_000, 1); }
    function test_depositUSDt() public { deposits(USDT, 10_000, 1); }
    function test_depositDOT() public { deposits(DOT, 1e16, 1e8); }
}
