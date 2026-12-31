// SPDX-License-Identifier: Apache-2.0
pragma solidity 0.8.38;
import { DepositTest } from "./Deposit.t.sol";
import { Kylix, Token } from "./Kylix.sol";

// Isolate the effect of settlement timing on one synthetic account. The same
// 60 price ticks occur at fixed chain time so no interest accrues. Not a clock,
// outage or service measurement. The separate catalog models remain required.
contract ExtendedTest is DepositTest {
    function startPosition() private {
        deposit(USDC, people[1], 200e6);
        deposit(USDT, people[0], 100e6);
        vm.prank(people[0]);
        core.borrow(USDC, 65e6, type(uint256).max, "", block.timestamp);
        Token(USDC).mint(LIQUIDATOR, 100e6);
    }

    function tick(uint256 i) private {
        uint256 priceWad = 1e18 - 4e17 * i / 60;
        push.set(USDT, priceWad);
        pull.set(USDT, priceWad);
    }

    function settle(uint256 amount) private {
        vm.prank(LIQUIDATOR);
        Kylix.Liquidation memory r = core.liquidate(
            people[0], USDC, USDT, amount * 1e18, amount, 0, "", block.timestamp
        );
        require(!r.badDebt && r.paid == amount && r.debtRemoved == amount, "ordinary payment");
    }

    function reconcile(uint256 paid, uint256 open, uint256 gross, uint256 bufferUsed) private {
        (,,, Kylix.Ledger memory l,) = core.getPool(USDC);
        require(l.debtShares == open*1e18 && core.getPosition(people[0],USDC).debtShares == l.debtShares, "open");
        require(100e6 - Token(USDC).balanceOf(LIQUIDATOR) == paid && l.cash == 135e6 + paid + bufferUsed, "cash");
        require(65e6 - paid - open == gross && l.reserves == 0 && l.buffer == 0, "gap");
        uint256 net = 200e6 - l.supplyShares * l.supplyIndex / Q;
        require(net == gross - bufferUsed, "net");
        emit log_named_string("rawUSDC", string.concat(
            vm.toString(100e6 - Token(USDC).balanceOf(LIQUIDATOR)), ",",
            vm.toString(l.debtShares / 1e18), ",", vm.toString(gross), ",",
            vm.toString(l.reserves), ",", vm.toString(bufferUsed), ",", vm.toString(net)
        ));
    }

    function test_r3Immediate() public {
        startPosition();
        for (uint256 i=1; i<=60; ++i) {
            tick(i);
            bool due = i==29 || i==43 || i==55;
            require(core.accountRisk(people[0], "").liquidatable == due, "settlement tick");
            if (due) settle(i==29 ? 32500000 : i==43 ? 16250000 : 8125000);
        }
        require(core.getPosition(people[0],USDT).depositShares == 18029540*1e18, "remaining collateral");
        reconcile(56875000,8125000,0,0);
    }

    function delayed(uint256 buffer) private {
        startPosition();
        if (buffer != 0) {
            Token(USDC).mint(people[2],buffer);
            vm.prank(people[2]);
            core.recapitalize(USDC,buffer);
        }
        for (uint256 i=1; i<=60; ++i) tick(i);
        settle(32500000);
        settle(16250000);
        Kylix.Terminal memory request = Kylix.Terminal(people[0], USDC, USDT,
            6500000*1e18,306000*1e18,6806000,0,0,block.timestamp);
        vm.prank(LIQUIDATOR);
        (bool ok, bytes memory data) = address(core).call(abi.encodeCall(core.liquidateTerminal,(request,"")));
        require(ok, "terminal settlement");
        Kylix.TerminalResult memory r = abi.decode(data,(Kylix.TerminalResult));
        require(r.badDebt && r.losses.length==1 && r.paid==6806000,"receipt");
        Kylix.Lost memory loss = r.losses[0];
        require(loss.asset == USDC && loss.individual == 9444000 && loss.total == 9444000,"gross");
        require(loss.reserves==0 && loss.buffer==buffer && loss.lenders==9444000-buffer,"loss");
        require(core.getPosition(people[0],USDT).depositShares==0,"remaining collateral");
        require(core.getPosition(LIQUIDATOR,USDT).claimShares==100e6*1e18,"collateral claim");
        reconcile(55556000,0,9444000,buffer);
    }
    function test_r3Delayed() public { delayed(0); }
    function test_r3DelayedWithBuffer() public { delayed(2e6); }
}
