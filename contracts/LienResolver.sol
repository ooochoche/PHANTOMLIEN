// SPDX-License-Identifier: MIT
pragma solidity ^0.8.25;

interface IPhantomLien {
    function getDecryptedEligibility(address borrower) external view returns (bool result, bool ready);
    function isChecked(address borrower) external view returns (bool);
}

/// @notice Composability bridge for loan disbursement.
/// @dev Reads the decrypted eligibility boolean from PhantomLien. Consumed by LoanPool and other downstream contracts.
contract LienResolver {
    IPhantomLien public phantomLien;

    constructor(address _phantomLien) {
        phantomLien = IPhantomLien(_phantomLien);
    }

    /// @notice Called by LoanPool or other contracts to check if borrower is eligible
    /// @param borrower The borrower address to check eligibility for
    /// @return true if borrower's collateral passes LTV check
    function isConditionMet(address borrower) external view returns (bool) {
        if (!phantomLien.isChecked(borrower)) {
            return false;
        }

        (bool eligible, bool ready) = phantomLien.getDecryptedEligibility(borrower);
        if (!ready) {
            return false;
        }

        return eligible;
    }
}
