// SPDX-License-Identifier: Apache-2.0
pragma solidity 0.8.38;

import { Kylix, Router, Vm, StartProxy, Token, Prices, Minimums } from "./Kylix.sol";

/// SEC-09: rounding stays within approved asset precision, and remainders are accounted for.
/// Runs the contract code that is live on Polkadot Hub, with invented accounts, amounts and prices.
/// Every expected value is calculated here again. None comes from a Kylix quote.
contract RoundingTest {
    Vm constant vm = Vm(address(uint160(uint256(keccak256("hevm cheat code")))));
    uint256 constant Q = 1e36; // shares * index / Q = the smallest units of an asset
    address constant USDC = 0x0000053900000000000000000000000001200000;
    address constant USDT = 0x000007c000000000000000000000000001200000;
    address constant DOT = address(0);
    uint256 constant SEED = 10_000; // Kylix must always hold this on top of its cash, for USDC and USDt
    address constant ROUTER = 0x1c1d781d7C810D1864A178191CCaCa586C67745b;
    address constant LIQUIDATOR = address(0x11C1);
    address constant TREASURY = address(0x777);

    enum Did {
        Supply, Borrow, Repay, RepayAll, Withdraw, WithdrawAll, CloseDeposit, Interest, CollectReserves, AddCapital,
        Liquidate, LiquidateDust, LiquidateTerminal, AbsorbDebt, RedeemClaim, CloseClaim, SupplierLoss
    }

    event log_named_string(string key, string value);

    Kylix core;
    Prices push;
    Prices pull;
    address[3] assets = [USDC, USDT, DOT];
    address[4] people = [address(0xA1), address(0xA2), address(0xA3), address(0xA4)];
    mapping(Did => mapping(address => uint256)) did;
    uint256 nextBorrower = 0x1000000;
    uint256 random;

    // Totals of one pool after interest up to now, and what the pool really holds.
    struct Pool { Kylix.Ledger l; uint256 debt; uint256 owed; uint256 held; }

    // ---------------------------------------------------------------- the live code with the live settings

    function setUp() public {
        string[11] memory names = ["administration", "claims", "math", "operations", "preferences", "risk-configuration", "settlement", "settlement-math", "implementation", "router", "proxy"];
        address[10] memory where = [
            0xB4d389C7c1C5c822b1d28af854f7D8612fA4864a, 0xC61B77315CB92cEFB0B191ebD75E3109f299Ab4b, 0x27DDb8D7eE6958Baff0EedfB9C7C97f50b773964,
            0x177FE8728E173a40Eee179De77df5CB35e569b77, 0x21b895015F987777aC019dB756cD2a459bE53885, 0xD4D6471C01CD8c814C563d8aB4235fb22983Fb18,
            0x3337971E0c9A726f15dD14165b5164D407fb4BdF, 0x23BDb356619c97F8C795Cd2f64a32B3D3F55eA99, 0xb043D2a2E20EA447e86D78203E5f3181B5f1264b, ROUTER
        ];
        for (uint256 i; i < 10; ++i) vm.etch(where[i], code(names[i]));
        vm.warp(1_800_000_000);
        vm.store(ROUTER, 0, bytes32(uint256(uint160(address(this))))); // this test governs its own copy
        core = Kylix(address(new StartProxy(where[8], abi.encodeCall(Kylix.initializeWithGuardians, (
            Kylix.Roles(address(this), address(0x6A), address(0xC0), TREASURY), Kylix.Bounds(4, 4, 4, 4, 4096, 14400), ROUTER, 14400, address(0x6B)
        )))));
        vm.etch(address(core), code(names[10]));

        push = new Prices();
        pull = new Prices();
        Token token = new Token();
        vm.etch(USDC, address(token).code);
        vm.etch(USDT, address(token).code);
        core.bindMinimumBalanceAdapter(address(new Minimums()));
        for (uint256 i; i < 3; ++i) {
            address a = assets[i];
            price(a, normal(a));
            Router(ROUTER).setAssetConfig(a, address(push), address(pull), 12, 5, a == DOT ? 20_000 : 5000);
            core.registerPool(a, identity(a), config(a));
            core.setPoolLimits(a, Kylix.Limits(type(uint128).max, type(uint128).max - 1e18, least(a), least(a), least(a)));
            if (a != DOT) {
                Token(a).mint(address(core), SEED);
                core.configureProtectedSeed(a, SEED, "evidence");
            }
            core.activatePool(a);
        }
    }

    /// The settings used here are the ones on Hub. The files hold what the live contracts answered.
    /// The caps are left out: Kylix changes them, and here they are open so that every operation can run.
    function test_settingsAreTheLiveOnes() public view {
        string[3] memory names = ["usdc", "usdt", "dot"];
        for (uint256 i; i < 3; ++i) {
            address a = assets[i];
            (Kylix.Identity memory x, Kylix.Config memory y, Kylix.Limits memory z,,) =
                abi.decode(code(string.concat("pool-", names[i])), (Kylix.Identity, Kylix.Config, Kylix.Limits, Kylix.Ledger, bool));
            require(keccak256(abi.encode(x, y)) == keccak256(abi.encode(identity(a), config(a))), "Kylix changed a pool setting");
            require(z.minSupplyRaw == least(a) && z.minBorrowRaw == least(a) && z.minWithdrawRaw == least(a), "Kylix changed a minimum");
        }
    }

    function code(string memory name) private view returns (bytes memory) {
        return vm.parseBytes(vm.readFile(string.concat("code/", name, ".hex")));
    }

    function identity(address a) public pure returns (Kylix.Identity memory) {
        return a == DOT ? Kylix.Identity(3, 18, 1e8) : Kylix.Identity(a == USDC ? 1 : 2, 6, 1);
    }

    /// These are the settings on Hub. run.mjs compares them with the live contract.
    function config(address a) public pure returns (Kylix.Config memory) {
        return Kylix.Config(
            Kylix.Curve(52e15, 30e15, 800e15, 800e15), a == DOT ? 650_000_000 : 750_000_000, a == DOT ? 750_000_000 : 800_000_000,
            100_000_000, 500_000, 80_000, 95e16, 1e18, 1e18, 1e9, type(uint128).max, type(uint128).max - 1e18
        );
    }

    function normal(address a) private pure returns (uint256) { return a == DOT ? 55e16 : 1e18; }
    function price(address a, uint256 value) private { push.set(a, value); pull.set(a, value); }
    function step_(address a) private pure returns (uint256) { return a == DOT ? 1e8 : 1; } // the smallest amount that can be sent
    function one(address a) private pure returns (uint256) { return a == DOT ? 1e18 : 1e6; }
    function least(address a) private pure returns (uint256) { return a == DOT ? 1e16 : 10_000; }

    // ---------------------------------------------------------------- independent arithmetic

    function floor(uint256 a, uint256 b, uint256 d) private pure returns (uint256) {
        unchecked {
            uint256 x = a * b;
            if (a == 0 || x / a == b) return x / d;
        }
        // Split a so that no product overflows. Every value here stays far below these limits.
        return a / d * b + a % d * b / d;
    }

    function ceil(uint256 a, uint256 b, uint256 d) private pure returns (uint256) {
        uint256 down = floor(a, b, d);
        return mulmod(a, b, d) == 0 ? down : down + 1;
    }

    function owed(uint256 shares, Kylix.Ledger memory l) private pure returns (uint256) { return floor(shares, l.supplyIndex, Q); }
    function debt(uint256 shares, Kylix.Ledger memory l) private pure returns (uint256) { return ceil(shares, l.borrowIndex, Q); }

    /// The state that Kylix would use for the next operation: stored totals plus interest up to now.
    function look(address a) private view returns (Pool memory p) {
        return fill(a, core.projectPool(a).projected);
    }

    function stored(address a) private view returns (Pool memory p) {
        (,,, Kylix.Ledger memory l,) = core.getPool(a);
        return fill(a, l);
    }

    function fill(address a, Kylix.Ledger memory l) private view returns (Pool memory p) {
        p.l = l;
        p.debt = debt(l.debtShares, l);
        p.owed = owed(l.supplyShares, l);
        p.held = a == DOT ? address(core).balance : Token(a).balanceOf(address(core)) - SEED;
        require(l.cash + p.debt == p.owed + l.reserves + l.buffer, "the pool does not add up");
        require(p.held == l.cash, "the pool does not hold its cash");
        require(l.cash % step_(a) == 0, "cash is not a whole number of transferable units");
    }

    // ---------------------------------------------------------------- one random step

    function draw(uint256 below) private returns (uint256) {
        random = uint256(keccak256(abi.encode(random)));
        return random % below;
    }

    /// From the smallest allowed amount up to about 10 million times that, in transferable units.
    function amount(address a) private returns (uint256 x) {
        x = least(a) * 10 ** draw(8);
        x += draw(x);
        x -= x % step_(a);
    }

    function min(uint256 a, uint256 b) private pure returns (uint256) { return a < b ? a : b; }

    function step() private {
        address a = assets[draw(3)];
        address who = people[draw(4)];
        uint256 kind = draw(17);
        if (kind < 3) supply(a, who, amount(a));
        else if (kind < 5) borrow(a, who, amount(a));
        else if (kind == 5) repay(a, who, amount(a), false);
        else if (kind == 6) repay(a, who, 0, true);
        else if (kind == 7) withdraw(a, who, amount(a), false);
        else if (kind == 8) withdraw(a, who, 0, true);
        else if (kind == 9) closeDeposit(a);
        else if (kind == 10) wait_(1 + draw(30 days));
        else if (kind == 11) collect(a);
        else if (kind == 12) addCapital(a, step_(a) * (1 + draw(100)));
        else liquidation(a, assets[draw(3)], draw(4));
        totals();
    }

    function pay(address a, address who, uint256 x) private returns (uint256 value) {
        if (a == DOT) { vm.deal(who, who.balance + x); return x; }
        Token(a).mint(who, x);
    }

    function wallet(address a, address who) private view returns (uint256) { return a == DOT ? who.balance : Token(a).balanceOf(who); }

    /// `lost` is what the person gave up beyond the exact amount. It must be at most one unit, and it must be in the buffer.
    function remainder(address a, Pool memory was, Pool memory now_, uint256 lost, uint256 limit) private pure {
        require(lost <= limit, "a remainder is larger than one transferable unit");
        require(now_.l.buffer == was.l.buffer + lost, "a remainder is not in the buffer");
        require(now_.l.reserves == was.l.reserves, "rounding changed the reserves");
        require(now_.l.borrowIndex == was.l.borrowIndex && now_.l.supplyIndex == was.l.supplyIndex, "rounding changed another person's balance");
        require(now_.l.cash % step_(a) == 0, "an amount is not transferable");
    }

    function supply(address a, address who, uint256 x) private {
        Pool memory was = look(a);
        uint256 mine = core.getPosition(who, a).depositShares;
        uint256 value = pay(a, who, x);
        vm.prank(who);
        uint256 minted = core.supply{ value: value }(a, x, 1, block.timestamp);
        Pool memory now_ = stored(a);
        require(now_.l.cash == was.l.cash + x, "supply cash");
        require(minted == floor(x, Q, was.l.supplyIndex), "supply shares must round down");
        require(core.getPosition(who, a).depositShares == mine + minted && now_.l.supplyShares == was.l.supplyShares + minted, "supply shares");
        near(x, owed(mine + minted, now_.l) - owed(mine, now_.l), 1);
        remainder(a, was, now_, x - (now_.owed - was.owed), 1);
        done(Did.Supply, a);
    }

    /// `more` may exceed `less` by at most `limit`, and must never be smaller.
    function near(uint256 more, uint256 less, uint256 limit) private pure {
        require(more >= less && more - less <= limit, "a person's own rounding is larger than allowed");
    }

    function room(address a, address who) private view returns (uint256) {
        Kylix.Risk memory r = core.accountRisk(who, "");
        if (!r.withinBorrowLimit) return 0;
        return floor((r.borrowLimit - r.debtHigh) * 9 / 10, one(a), push.price(a));
    }

    function borrow(address a, address who, uint256 x) private returns (bool) {
        Pool memory was = look(a);
        x = min(x, min(was.l.cash, room(a, who)));
        x -= x % step_(a);
        if (x < least(a)) return false;
        uint256 mine = core.getPosition(who, a).debtShares;
        uint256 had = wallet(a, who);
        vm.prank(who);
        uint256 minted = core.borrow(a, x, type(uint256).max, "", block.timestamp);
        Pool memory now_ = stored(a);
        require(wallet(a, who) == had + x && now_.l.cash == was.l.cash - x, "borrow cash");
        require(minted == ceil(x, Q, was.l.borrowIndex), "debt shares must round up");
        require(core.getPosition(who, a).debtShares == mine + minted && now_.l.debtShares == was.l.debtShares + minted, "debt shares");
        near(debt(mine + minted, now_.l) - debt(mine, now_.l), x, 1);
        remainder(a, was, now_, now_.debt - was.debt - x, 1);
        done(Did.Borrow, a);
        return true;
    }

    function done(Did what, address a) private { ++did[what][a]; }

    function repay(address a, address who, uint256 x, bool all) private {
        Pool memory was = look(a);
        uint256 mine = core.getPosition(who, a).debtShares;
        if (mine == 0) return;
        uint256 unit = step_(a);
        uint256 full = (debt(mine, was.l) + unit - 1) / unit * unit;
        if (all) x = full + draw(3) * unit;
        uint256 value = pay(a, who, x);
        uint256 had = wallet(a, who);
        vm.prank(who);
        (uint256 paid, uint256 burned) = all ? core.repayAll{ value: value }(a, x, block.timestamp) : core.repay{ value: value }(a, x, block.timestamp);
        Pool memory now_ = stored(a);
        require(had - wallet(a, who) == paid && now_.l.cash == was.l.cash + paid && paid <= x && paid % unit == 0, "repayment cash");
        require(burned == (x >= full ? mine : floor(x, Q, was.l.borrowIndex)), "repaid shares must round down");
        require(core.getPosition(who, a).debtShares == mine - burned && now_.l.debtShares == was.l.debtShares - burned, "repaid shares");
        near(paid, debt(mine, now_.l) - debt(mine - burned, now_.l), unit);
        remainder(a, was, now_, paid - (was.debt - now_.debt), unit);
        done(all ? Did.RepayAll : Did.Repay, a);
    }

    function withdraw(address a, address who, uint256 x, bool all) private returns (bool) {
        Pool memory was = look(a);
        Kylix.Position memory p = core.getPosition(who, a);
        uint256 unit = step_(a);
        uint256 most = owed(p.depositShares, was.l) / unit * unit;
        Kylix.Risk memory r = core.accountRisk(who, "");
        bool indebted = r.debtHigh != 0 && !p.collateralDisabled;
        if (all && (indebted || most == 0 || most > was.l.cash)) return false;
        if (!all) {
            x = min(x, min(most, was.l.cash));
            if (indebted) x = min(x, r.withinBorrowLimit ? floor(room(a, who), 1e9, config(a).collateralFactorPpb) : 0);
            x -= x % unit;
            if (x < least(a)) return false;
        }
        uint256 had = wallet(a, who);
        uint256 burned;
        vm.prank(who);
        if (all) (x, burned) = core.withdrawAll(a, 1, block.timestamp, "");
        else burned = core.withdraw(a, x, block.timestamp, "");
        require(burned == (all ? p.depositShares : ceil(x, Q, was.l.supplyIndex)), "withdrawn shares must round up");
        if (all) require(x == most, "the whole balance rounds down to a transferable amount");
        require(wallet(a, who) == had + x, "withdrawal cash");
        require(core.getPosition(who, a).depositShares == p.depositShares - burned, "withdrawn shares");
        _paidOut(a, was, p.depositShares, burned, x, all ? unit : 1);
        done(all ? Did.WithdrawAll : Did.Withdraw, a);
        return true;
    }

    function _paidOut(address a, Pool memory was, uint256 mine, uint256 burned, uint256 x, uint256 limit) private view {
        Pool memory now_ = stored(a);
        require(now_.l.cash == was.l.cash - x && now_.l.supplyShares == was.l.supplyShares - burned, "payout totals");
        near(owed(mine, now_.l) - owed(mine - burned, now_.l), x, limit);
        remainder(a, was, now_, was.owed - now_.owed - x, limit);
    }

    /// A visitor deposits, earns, withdraws every transferable unit, then closes the rest. It is worth less than one unit.
    function closeDeposit(address a) private {
        address who = address(uint160(nextBorrower++));
        supply(a, who, amount(a) * 10);
        wait_(1 + draw(3 days));
        Pool memory was = look(a);
        uint256 x = owed(core.getPosition(who, a).depositShares, was.l);
        x -= x % step_(a);
        if (x > was.l.cash) supply(a, people[2], x);
        require(withdraw(a, who, x, false), "a visitor could not withdraw");
        was = look(a);
        uint256 mine = core.getPosition(who, a).depositShares;
        if (mine == 0) return; // nothing was left
        require(owed(mine, was.l) < step_(a), "more than one unit was left");
        vm.prank(who);
        require(core.closeDustPosition(a, 0) == mine, "all shares close");
        _paidOut(a, was, mine, mine, 0, step_(a));
        done(Did.CloseDeposit, a);
    }

    /// Interest is split into reserves, suppliers and buffer. Nothing is created or lost.
    function wait_(uint256 time) private {
        vm.warp(vm.getBlockTimestamp() + time);
        // The interval starts where Kylix last saved. The next operation must start from the same result.
        for (uint256 i; i < 3; ++i) interest(assets[i]);
    }

    function interest(address a) private {
        Pool memory was = stored(a);
        Pool memory now_ = look(a);
        uint256 earned = now_.debt - was.debt;
        uint256 cut = earned / 10; // the reserve factor is 10%
        require(now_.l.reserves == was.l.reserves + cut, "reserves receive 10%, rounded down");
        uint256 share = was.owed == 0 ? 0 : floor(earned - cut, was.owed, was.owed + was.l.reserves + was.l.buffer);
        uint256 credited = now_.owed - was.owed;
        near(share, credited, 1 + was.l.supplyShares / Q);
        require(now_.l.buffer == was.l.buffer + (earned - cut - credited), "undistributed interest is not in the buffer");
        if (earned != 0) done(Did.Interest, a);
    }

    function collect(address a) private {
        Pool memory was = look(a);
        uint256 x = min(was.l.reserves, was.l.cash);
        x -= x % step_(a);
        if (x == 0) return;
        uint256 had = wallet(a, TREASURY);
        require(core.collectReserves(a, type(uint128).max) == x && wallet(a, TREASURY) == had + x, "collected amount rounds down");
        Pool memory now_ = stored(a);
        require(now_.l.cash == was.l.cash - x && now_.l.reserves == was.l.reserves - x && now_.l.buffer == was.l.buffer && now_.owed == was.owed, "collection is exact");
        done(Did.CollectReserves, a);
    }

    function addCapital(address a, uint256 x) private {
        Pool memory was = look(a);
        uint256 value = pay(a, people[0], x);
        vm.prank(people[0]);
        core.recapitalize{ value: value }(a, x);
        Pool memory now_ = stored(a);
        require(now_.l.cash == was.l.cash + x && now_.owed == was.owed, "capital is exact");
        remainder(a, was, now_, x, x);
        done(Did.AddCapital, a);
    }

    // ---------------------------------------------------------------- liquidations and losses

    struct Case { address who; address d; address c; uint256 debtShares; uint256 depositShares; uint256 low; uint256 burned; uint256 paid; uint256 claims; uint256 budget; Pool wasD; Pool wasC; }

    /// A new borrower takes a loan, its collateral falls in price, and one of the four closing paths runs.
    function liquidation(address d, address c, uint256 path) private {
        Case memory k;
        if (d == c) return;
        (k.d, k.c, k.who) = (d, c, address(uint160(nextBorrower++)));
        // Paths 1 and 2 need collateral worth less than 1 USD after the fall.
        uint256 x = path == 0 || path == 3 ? amount(c) * 100 : one(c) + draw(one(c));
        x -= x % step_(c);
        supply(c, k.who, x);
        if (look(d).l.cash < 4 * one(d)) supply(d, people[1], 10 * one(d) + amount(d));
        if (!borrow(d, k.who, look(d).l.cash / (path == 3 ? 10 : 2))) { goodbye(c, k.who); return; }
        wait_(1 + draw(3 days));
        k.wasD = look(d);
        k.wasC = look(c);
        k.debtShares = core.getPosition(k.who, d).debtShares;
        k.depositShares = core.getPosition(k.who, c).depositShares;
        if (path == 3) absorb(k);
        else {
            Kylix.Risk memory r = core.accountRisk(k.who, "");
            // Health 0.97 for an ordinary liquidation. Otherwise the collateral is worth 40% of the loan.
            k.low = path == 0 ? floor(normal(c), r.debtLow * 97 / 100, r.threshold) : floor(normal(c), r.debtLow * 4 / 10, r.collateralHigh);
            price(c, k.low);
            uint256 has = wallet(d, LIQUIDATOR);
            k.budget = (2 * k.wasD.debt / step_(d) + 1) * step_(d);
            uint256 value = pay(d, LIQUIDATOR, k.budget);
            if (path == 0) ordinary(k, value);
            else if (path == 1) lastPart(k, value);
            else terminal(k, value);
            k.paid = has + k.budget - wallet(d, LIQUIDATOR);
            price(c, normal(c));
            claims(k);
        }
        settled(k);
        redeem(c);
        repay(d, k.who, 0, true);
        goodbye(c, k.who);
        require(core.getPosition(k.who, d).debtShares == 0, "a temporary borrower still has a loan");
    }

    function ordinary(Case memory k, uint256 value) private {
        k.burned = k.debtShares * (1 + draw(500_000)) / 1_000_000;
        vm.prank(LIQUIDATOR);
        Kylix.Liquidation memory r = core.liquidate{ value: value }(k.who, k.d, k.c, k.burned, k.budget, 0, "", block.timestamp);
        uint256 removed = debt(k.debtShares, k.wasD.l) - debt(k.debtShares - k.burned, k.wasD.l);
        require(r.debtRemoved == removed, "removed debt");
        near(r.paid, removed, step_(k.d));
        // The liquidator receives the repaid value plus 8% in collateral, rounded down at every stage and never up.
        uint256 usd = floor(removed * push.price(k.d), 108, 100 * one(k.d));
        uint256 exact = floor(usd, one(k.c), k.low);
        // Three roundings of up to one unit each, plus the rounding of the dollar value (1e-18 USD).
        near(exact, r.claimRaw, 3 + floor(108, one(k.c), 100 * k.low) + (k.c == DOT ? 1 : 0));
        k.claims = r.claimShares;
        done(Did.Liquidate, k.d);
    }

    /// The payment that covers all remaining collateral plus the 8% bonus.
    function covering(Case memory k, uint256 collateralUsd) private view returns (uint256 shares) {
        uint256 raw = ceil(collateralUsd, one(k.d) * 100, push.price(k.d) * 108) + 2 * step_(k.d);
        shares = ceil(raw, Q, k.wasD.l.borrowIndex);
    }

    function lastPart(Case memory k, uint256 value) private {
        k.burned = covering(k, core.accountRisk(k.who, "").collateralHigh);
        k.claims = k.depositShares;
        vm.prank(LIQUIDATOR);
        core.liquidateDust{ value: value }(k.who, k.d, k.burned, k.budget, 0, "", block.timestamp);
        done(Did.LiquidateDust, k.d);
    }

    function terminal(Case memory k, uint256 value) private {
        uint256 first = k.debtShares / 10;
        uint256 usd = core.accountRisk(k.who, "").collateralHigh;
        uint256 taken = floor(debt(first, k.wasD.l), push.price(k.d), one(k.d)) * 108 / 100;
        uint256 second = covering(k, usd - taken + 1e13);
        k.burned = first + second;
        k.claims = k.depositShares;
        vm.prank(LIQUIDATOR);
        core.liquidateTerminal{ value: value }(Kylix.Terminal(k.who, k.d, k.c, first, second, k.budget, 0, 0, block.timestamp), "");
        done(Did.LiquidateTerminal, k.d);
    }

    /// Governance marks the small deposit as worthless, so the whole loan becomes a loss.
    function absorb(Case memory k) private {
        core.setUnpricedDustRaw(k.c, (owed(k.depositShares, k.wasC.l) / step_(k.c) + 1) * step_(k.c));
        core.absorbBadDebt(k.who);
        core.setUnpricedDustRaw(k.c, 0);
        done(Did.AbsorbDebt, k.d);
    }

    /// The liquidator's new claim is exactly what the borrower lost. Collateral totals do not move.
    function claims(Case memory k) private view {
        require(core.getPosition(k.who, k.c).depositShares == k.depositShares - k.claims, "collateral taken");
        require(core.getPosition(LIQUIDATOR, k.c).claimShares == k.claims, "collateral received");
        Pool memory now_ = look(k.c);
        require(keccak256(abi.encode(now_)) == keccak256(abi.encode(k.wasC)), "collateral pool changed");
    }

    function settled(Case memory k) private {
        Pool memory was = k.wasD;
        Pool memory now_ = stored(k.d);
        uint256 left = core.getPosition(k.who, k.d).debtShares;
        uint256 unit = step_(k.d);
        require(k.paid % unit == 0 && now_.l.cash == was.l.cash + k.paid, "liquidation cash");
        near(k.paid, k.burned == 0 ? 0 : debt(k.debtShares, was.l) - debt(k.debtShares - k.burned, was.l), unit);
        uint256 afterPayment = debt(was.l.debtShares - k.burned, was.l);
        uint256 buffer = was.l.buffer + k.paid - (was.debt - afterPayment);
        if (left != 0) {
            require(now_.l.debtShares == was.l.debtShares - k.burned, "liquidated shares");
            remainder(k.d, was, now_, buffer - was.l.buffer, unit);
            return;
        }
        // A loss is taken from the buffer first, then from the reserves, then from suppliers.
        require(now_.l.debtShares == was.l.debtShares - k.debtShares, "absorbed shares");
        uint256 loss = afterPayment - now_.debt;
        uint256 part = min(buffer, loss);
        buffer -= part;
        loss -= part;
        part = min(was.l.reserves, loss);
        loss -= part;
        require(now_.l.reserves == was.l.reserves - part, "reserves used");
        // Lowering every balance can take slightly more than the loss. That part stays in the buffer.
        uint256 extra = was.owed - now_.owed - loss;
        require(loss == 0 ? extra == 0 : extra <= 1 + was.l.supplyShares / Q, "supplier loss rounding");
        require(now_.l.buffer == buffer + extra, "loss remainder is not in the buffer");
        if (loss != 0) done(Did.SupplierLoss, k.d);
    }

    /// The liquidator takes the collateral out, except for a part worth less than one unit, and closes that part.
    function redeem(address a) private {
        uint256 mine = core.getPosition(LIQUIDATOR, a).claimShares;
        if (mine == 0) return;
        Pool memory was = look(a);
        uint256 rest = Q / was.l.supplyIndex * step_(a) / 2;
        uint256 x = mine <= rest ? 0 : owed(mine - rest, was.l);
        x -= x % step_(a);
        if (x > was.l.cash) { supply(a, people[2], x + least(a)); was = look(a); }
        if (x != 0) {
            uint256 had = wallet(a, LIQUIDATOR);
            vm.prank(LIQUIDATOR);
            (uint256 paid,) = core.withdrawLiquidationClaim(a, mine - rest, 1, LIQUIDATOR, block.timestamp);
            require(paid == x && wallet(a, LIQUIDATOR) == had + x, "claim rounds down to a transferable amount");
            _paidOut(a, was, mine, mine - rest, x, step_(a));
            mine = rest;
            was = look(a);
            done(Did.RedeemClaim, a);
        }
        vm.prank(LIQUIDATOR);
        require(core.closeDustPosition(a, 1) == mine, "all claim shares close");
        _paidOut(a, was, mine, mine, 0, step_(a));
        done(Did.CloseClaim, a);
    }

    // ---------------------------------------------------------------- everybody together

    function totals() private view {
        for (uint256 i; i < 3; ++i) {
            address a = assets[i];
            Pool memory p = look(a);
            uint256 deposits; uint256 debts; uint256 values; uint256 dues;
            for (uint256 j; j < 4; ++j) {
                Kylix.Position memory x = core.getPosition(people[j], a);
                deposits += x.depositShares;
                debts += x.debtShares;
                values += owed(x.depositShares, p.l);
                dues += debt(x.debtShares, p.l);
            }
            require(deposits == p.l.supplyShares && debts == p.l.debtShares, "somebody's shares are missing");
            // The pool owes at least what people see, and borrowers owe at least what the pool counts.
            require(p.owed >= values && p.owed - values <= 4 && dues >= p.debt && dues - p.debt <= 4, "people and totals differ");
        }
    }

    function leave(address a, address who) private {
        if (withdraw(a, who, 0, true)) return;
        Pool memory was = look(a);
        uint256 mine = core.getPosition(who, a).depositShares;
        if (mine == 0) return;
        vm.prank(who);
        require(core.closeDustPosition(a, 0) == mine, "a deposit could not leave");
        _paidOut(a, was, mine, mine, 0, step_(a));
    }

    /// A temporary account takes everything out. Another person deposits first if the pool has too little cash.
    function goodbye(address a, address who) private {
        uint256 x = owed(core.getPosition(who, a).depositShares, look(a).l);
        x -= x % step_(a);
        if (x > look(a).l.cash) supply(a, people[2], x + least(a));
        leave(a, who);
        require(core.getPosition(who, a).depositShares == 0, "a temporary account still has a deposit");
    }

    /// Everybody repays and leaves. What stays must be exactly the reserves and the buffer.
    function everybodyLeaves() private {
        for (uint256 i; i < 3; ++i) for (uint256 j; j < 4; ++j) repay(assets[i], people[j], 0, true);
        for (uint256 i; i < 3; ++i) {
            for (uint256 j; j < 4; ++j) leave(assets[i], people[j]);
            collect(assets[i]);
            Pool memory p = stored(assets[i]);
            require(p.l.debtShares == 0 && p.l.supplyShares == 0 && p.l.cash == p.l.reserves + p.l.buffer, "money is missing at the end");
            require(p.l.reserves < step_(assets[i]), "collectable reserves stayed behind");
        }
    }

    /// Random histories of 40 steps, each followed by everybody leaving.
    function testFuzz_everyRemainderIsSmallAndAccountedFor(uint256 seed) public {
        random = seed;
        for (uint256 i; i < 40; ++i) step();
        everybodyLeaves();
    }

    /// A fixed long history. Every operation must have happened, or the test proves nothing.
    function test_everyOperationHappens() public {
        random = 9;
        for (uint256 i; i < 2500; ++i) step();
        everybodyLeaves();
        string[17] memory names = [
            "deposit", "borrow", "repay part", "repay all", "withdraw part", "withdraw all", "close a leftover deposit", "interest",
            "collect reserves", "add capital", "liquidate", "liquidate the last collateral", "liquidate and write off", "write off a loan",
            "take out liquidated collateral", "close a leftover claim", "loss for lenders"
        ];
        for (uint256 i; i < names.length; ++i) {
            string memory line = "";
            for (uint256 j; j < 3; ++j) {
                uint256 times = did[Did(i)][assets[j]];
                line = string.concat(line, j == 0 ? "USDC " : j == 1 ? ", USDt " : ", DOT ", vm.toString(times));
                require(times >= 5, string.concat("this almost never happened: ", names[i]));
            }
            emit log_named_string(names[i], line);
        }
    }
}
