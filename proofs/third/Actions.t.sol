// SPDX-License-Identifier: Apache-2.0
pragma solidity 0.8.38;

import { WithdrawalTest } from "./Withdrawal.t.sol";
import { Kylix, Token } from "./Kylix.sol";

// Same balance layout as Token. Track finite approvals for the two depositors.
contract ApprovedToken {
    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;
    function decimals() external pure returns (uint8) { return 6; }
    function mint(address to, uint256 amount) external { balanceOf[to] += amount; }
    function approve(address spender, uint256 amount) external returns (bool) {
        allowance[msg.sender][spender] = amount;
        return true;
    }
    function transferFrom(address from, address to, uint256 amount) external returns (bool) {
        allowance[from][msg.sender] -= amount;
        balanceOf[from] -= amount;
        balanceOf[to] += amount;
        return true;
    }
    function transfer(address to, uint256 amount) external returns (bool) {
        balanceOf[msg.sender] -= amount;
        balanceOf[to] += amount;
        return true;
    }
}

contract ActionsTest is WithdrawalTest {
    function loan() private {
        deposit(USDC, people[1], 100e6);
        deposit(USDT, people[0], 100e6);
        vm.prank(people[0]);
        core.borrow(USDC, 75e6, type(uint256).max, "", block.timestamp);
    }

    function test_valuation() public {
        loan();
        pull.set(USDT, 999e15);
        push.set(USDC, 1001e15);
        Kylix.Risk memory r = core.accountRisk(people[0], "");
        require(r.collateralLow == 999e17 && r.debtHigh == 75075e15, "reference bounds");
        require(r.borrowLimit == 74925e15 && !r.withinBorrowLimit, "capacity");
    }

    function test_priceRecovery() public {
        loan();
        pull.set(USDT, 0);
        (bool priced,) = address(core).staticcall(abi.encodeCall(core.accountRisk, (people[0], "")));
        require(!priced, "missing price");
        vm.prank(people[0]);
        (uint256 paid, uint256 burned) = core.repay(USDC, 5e6, block.timestamp);
        require(paid == 5e6 && burned == 5e24, "available repayment");
        pull.set(USDT, 1e18);
        Kylix.Risk memory r = core.accountRisk(people[0], "");
        require(r.withinBorrowLimit && r.debtHigh == 70e18, "restored risk");
    }

    function test_liquidation() public {
        loan();
        Token(USDC).mint(LIQUIDATOR, 20e6);
        bytes memory callData = abi.encodeCall(core.liquidate,
            (people[0], USDC, USDT, 20e24, 20e6, 0, "", block.timestamp));
        require(!core.accountRisk(people[0], "").liquidatable, "healthy");
        vm.prank(LIQUIDATOR);
        (bool ok,) = address(core).call(callData);
        require(!ok && core.getPosition(people[0], USDC).debtShares == 75e24, "healthy refusal");
        require(core.getPosition(people[0], USDT).depositShares == 100e24, "collateral protected");
        push.set(USDT, 9e17);
        pull.set(USDT, 9e17);
        require(core.accountRisk(people[0], "").liquidatable, "threshold");
        vm.prank(LIQUIDATOR);
        Kylix.Liquidation memory r = core.liquidate(people[0], USDC, USDT, 20e24, 20e6, 0, "", block.timestamp);
        // Divide by 0.9 then apply 8%, flooring at each stage.
        uint256 claim = uint256(20e6) * 10 / 9 * 108 / 100;
        require(r.paid == 20e6 && r.debtRemoved == 20e6 && r.claimRaw == claim, "settlement");
        require(core.getPosition(people[0], USDC).debtShares == 55e24, "remaining debt");
        require(core.getPosition(people[0], USDT).depositShares == 100e24 - claim * 1e18, "collateral debit");
        require(core.getPosition(LIQUIDATOR, USDT).claimShares == claim * 1e18, "claim");
        require(Token(USDC).balanceOf(LIQUIDATOR) == 0, "payment");
    }

    function test_rejectedTransfer() public {
        deposit(USDC, people[0], 10e6);
        Snapshot memory before_ = snapshot(USDC, people[0]);
        require(before_.wallet == 0, "insufficient funds");
        vm.prank(people[0]);
        (bool ok,) = address(core).call(abi.encodeCall(core.supply, (USDC, 1e6, 1, block.timestamp)));
        require(!ok && keccak256(abi.encode(before_)) == keccak256(abi.encode(snapshot(USDC, people[0]))), "rollback");
        deposit(USDC, people[0], 1e6);
    }

    function test_movements() public {
        test_withdrawUSDC();
        test_withdrawUSDt();
        test_withdrawDOT();
    }

    // Mirror the two four-row allowance tables in sec-12/plans.json.
    // The token doubles spend against the local Core proxy, with synthetic owners.
    function checkAllowances(address asset) private {
        vm.etch(asset, address(new ApprovedToken()).code);
        ApprovedToken token = ApprovedToken(asset);
        address spender = address(core);
        address owner = people[0];
        uint256[4] memory initial = [uint256(0), 40000, 100000, 150000];
        for (uint256 i; i < initial.length; ++i) {
            vm.prank(owner);
            require(token.approve(spender, initial[i]), "setup");
            require(token.allowance(owner, spender) == initial[i], "starting allowance");
            if (initial[i] < 100000) {
                vm.prank(owner);
                require(token.approve(spender, 100000), "replace allowance");
            }
            uint256 cap = token.allowance(owner, spender);
            require(cap == (i == 3 ? 150000 : 100000), "approved amount");
            deposit(asset, owner, 100000);
            uint256 left = token.allowance(owner, spender);
            require(cap - left == 100000 && left == (i == 3 ? 50000 : 0), "spend and remainder");
        }
    }

    function test_allowances() public {
        checkAllowances(USDC);
        checkAllowances(USDT);
    }

    function other() private view returns (bytes32) {
        return keccak256(abi.encode(core.getPosition(people[2], USDC), core.getPosition(people[2], USDT),
            Token(USDC).balanceOf(people[2]), Token(USDT).balanceOf(people[2]),
            Token(USDC).allowance(people[2], address(core))));
    }

    function test_otherDepositor() public {
        vm.etch(USDC, address(new ApprovedToken()).code);
        vm.prank(people[2]);
        ApprovedToken(USDC).approve(address(core), 15e6);
        deposit(USDC, people[2], 12e6);
        require(ApprovedToken(USDC).allowance(people[2], address(core)) == 3e6, "residual");
        vm.prank(people[1]);
        ApprovedToken(USDC).approve(address(core), 100e6);
        Token(USDC).mint(people[2], 4e6);
        bytes32 prior = other();
        loan();
        require(ApprovedToken(USDC).allowance(people[1], address(core)) == 0, "fully spent");
        require(prior == other(), "other depositor");
    }
}
