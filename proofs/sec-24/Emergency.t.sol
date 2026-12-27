// SPDX-License-Identifier: Apache-2.0
pragma solidity 0.8.38;

import { DepositTest } from "./Deposit.t.sol";

interface Modes {
    function pauseMode() external view returns (uint8);
    function riskPause() external;
    function halt() external;
    function reopen(uint64 incident, bytes32 referenceHash) external;
    function resumeNormal(uint64 incident) external;
}

contract EmergencyTest is DepositTest {
    function loan() private {
        deposit(USDT, people[1], 100e6);
        deposit(USDC, people[0], 100e6);
        vm.prank(people[0]);
        core.borrow(USDT, 30e6, type(uint256).max, "", block.timestamp);
    }

    function expectPaused(bytes memory request, uint8 mode, uint8 action) private {
        bytes32 prior = balances();
        vm.prank(people[0]);
        (bool ok, bytes memory result) = address(core).call(request);
        bytes memory expected = abi.encodeWithSignature("OperationPaused(uint8,uint8)", mode, action);
        require(!ok && keccak256(result) == keccak256(expected), "expected pause reason");
        require(prior == balances(), "balances after refusal");
    }

    function balances() private view returns (bytes32) {
        return keccak256(abi.encode(snapshot(USDT, people[0]), snapshot(USDC, people[0]),
            core.getPosition(people[0], USDT).debtShares));
    }

    function repayTen() private {
        address borrower = people[0];
        Snapshot memory prior = snapshot(USDT, borrower);
        uint256 debt = core.getPosition(borrower, USDT).debtShares;
        vm.prank(borrower);
        (uint256 paid, uint256 removed) = core.repay(USDT, 10e6, block.timestamp);
        Snapshot memory current = snapshot(USDT, borrower);
        require(paid == 10e6 && removed == 10e6 * 1e18, "repayment amounts");
        require(prior.wallet - current.wallet == paid && current.held - prior.held == paid, "repayment transfer");
        require(current.cash - prior.cash == paid, "repayment cash");
        require(debt - core.getPosition(borrower, USDT).debtShares == removed, "repayment debt");
    }

    function test_riskPause() public {
        loan();
        Modes service = Modes(address(core));
        vm.prank(address(0x6A));
        service.riskPause();
        require(service.pauseMode() == 1, "risk paused");
        expectPaused(abi.encodeCall(core.borrow, (USDT, 1e6, type(uint256).max, "", block.timestamp)), 1, 1);
        repayTen();
    }

    function test_haltAndReopen() public {
        loan();
        Modes service = Modes(address(core));
        vm.prank(address(0xC0));
        service.halt();
        require(service.pauseMode() == 2, "halted");
        expectPaused(abi.encodeCall(core.repay, (USDT, 10e6, block.timestamp)), 2, 3);
        service.reopen(1, keccak256("local reconciliation"));
        require(service.pauseMode() == 1, "reopened");
        repayTen();
        service.resumeNormal(1);
        require(service.pauseMode() == 0, "normal");
        repayTen();
    }
}
