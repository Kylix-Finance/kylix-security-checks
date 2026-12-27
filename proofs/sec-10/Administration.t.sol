// SPDX-License-Identifier: Apache-2.0
pragma solidity 0.8.38;

import { RoundingTest } from "./Rounding.t.sol";
import { Kylix } from "./Kylix.sol";

interface RolesView {
    function authorities() external view returns (Kylix.Roles memory);
}

contract AdministrationTest is RoundingTest {
    function test_poolLimits() public {
        // In this local fixture the test contract is the appointed timelock.
        require(RolesView(address(core)).authorities().timelock == address(this), "fixture authority");
        (,, Kylix.Limits memory limitsBefore,,) = core.getPool(USDC);
        bytes32 beforeHash = keccak256(abi.encode(limitsBefore));
        limitsBefore.borrowCapRaw = 0;
        require(keccak256(abi.encode(limitsBefore)) != beforeHash, "different limits required");

        vm.prank(people[0]);
        (bool ok, bytes memory result) = address(core).call(abi.encodeCall(core.setPoolLimits, (USDC, limitsBefore)));
        require(!ok && bytes4(result) == bytes4(keccak256("Unauthorized(address,bytes32)")), "expected role refusal");
        (,, Kylix.Limits memory unchanged,,) = core.getPool(USDC);
        require(keccak256(abi.encode(unchanged)) == beforeHash, "limits after refusal");

        core.setPoolLimits(USDC, limitsBefore);
        (,, Kylix.Limits memory applied,,) = core.getPool(USDC);
        require(keccak256(abi.encode(applied)) == keccak256(abi.encode(limitsBefore)), "limits after approval");
    }
}
