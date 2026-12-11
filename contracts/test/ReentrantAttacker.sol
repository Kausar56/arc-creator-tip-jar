// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "../CreatorTipJar.sol";

/// @dev Test-only attacker: tries to re-enter claimRefund/withdrawGoal/tip
///      while receiving funds. Every re-entry must fail.
contract ReentrantAttacker {
    CreatorTipJar public jar;
    uint256 public goalId;
    uint256 public reentryAttempts;
    uint256 public reentrySuccesses;

    constructor(CreatorTipJar jar_) {
        jar = jar_;
    }

    function register(string calldata handle) external {
        jar.registerCreator(handle, "Attacker", "", "Test");
    }

    function createGoal(uint256 target, uint64 deadline) external returns (uint256) {
        goalId = jar.createGoal("attack goal", target, deadline);
        return goalId;
    }

    function contribute(uint256 id) external payable {
        goalId = id;
        jar.contribute{value: msg.value}(id);
    }

    function refund() external {
        jar.claimRefund(goalId);
    }

    function withdraw() external {
        jar.withdrawGoal(goalId);
    }

    receive() external payable {
        reentryAttempts++;
        try jar.claimRefund(goalId) {
            reentrySuccesses++;
        } catch {}
        try jar.withdrawGoal(goalId) {
            reentrySuccesses++;
        } catch {}
    }
}
