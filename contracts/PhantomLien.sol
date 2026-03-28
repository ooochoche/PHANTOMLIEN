// SPDX-License-Identifier: MIT
pragma solidity ^0.8.25;

import "@fhenixprotocol/cofhe-contracts/FHE.sol";

contract PhantomLien {
    struct Position {
        euint64 collateralValue;
        euint64 loanAmount;
        ebool eligible;
        bool exists;
        bool checked;
    }

    uint64 public maxLTV; // e.g. 75 = 75%
    mapping(address => Position) private positions;

    event CollateralSubmitted(address indexed borrower);
    event EligibilityChecked(address indexed borrower);
    event CollateralUpdated(address indexed borrower);

    constructor(uint64 _maxLTV) {
        require(_maxLTV > 0 && _maxLTV <= 100, "Invalid LTV");
        maxLTV = _maxLTV;
    }

    function submitCollateral(
        InEuint64 memory _collateral,
        InEuint64 memory _loan
    ) external {
        euint64 collateral = FHE.asEuint64(_collateral);
        euint64 loan = FHE.asEuint64(_loan);

        FHE.allowThis(collateral);
        FHE.allowThis(loan);
        FHE.allowSender(collateral);
        FHE.allowSender(loan);

        positions[msg.sender] = Position({
            collateralValue: collateral,
            loanAmount: loan,
            eligible: FHE.asEbool(false),
            exists: true,
            checked: false
        });

        emit CollateralSubmitted(msg.sender);
    }

    function hasPosition(address borrower) external view returns (bool) {
        return positions[borrower].exists;
    }

    function checkEligibility(address borrower) external {
        Position storage pos = positions[borrower];
        require(pos.exists, "No position");

        // Cross-multiply to avoid division:
        // loan / collateral <= maxLTV / 100
        // is equivalent to: loan * 100 <= collateral * maxLTV
        euint64 lhs = FHE.mul(pos.loanAmount, FHE.asEuint64(100));
        euint64 rhs = FHE.mul(pos.collateralValue, FHE.asEuint64(maxLTV));

        ebool result = FHE.lte(lhs, rhs);

        FHE.allowThis(result);
        FHE.allowSender(result);
        FHE.allow(result, borrower);

        pos.eligible = result;
        pos.checked = true;

        emit EligibilityChecked(borrower);
    }

    function getEligibility(address borrower) external view returns (ebool) {
        require(positions[borrower].checked, "Not checked yet");
        return positions[borrower].eligible;
    }

    function isChecked(address borrower) external view returns (bool) {
        return positions[borrower].checked;
    }

    function decryptEligibility(address borrower) external {
        require(positions[borrower].checked, "Not checked yet");
        FHE.decrypt(positions[borrower].eligible);
    }

    function getDecryptedEligibility(address borrower) external view returns (bool result, bool ready) {
        require(positions[borrower].checked, "Not checked yet");
        return FHE.getDecryptResultSafe(positions[borrower].eligible);
    }

    function updateCollateral(InEuint64 memory _newCollateral) external {
        Position storage pos = positions[msg.sender];
        require(pos.exists, "No position");

        euint64 newCollateral = FHE.asEuint64(_newCollateral);
        FHE.allowThis(newCollateral);
        FHE.allowSender(newCollateral);

        pos.collateralValue = newCollateral;
        pos.checked = false; // force recheck

        emit CollateralUpdated(msg.sender);
    }
}
