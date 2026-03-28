// SPDX-License-Identifier: MIT
pragma solidity ^0.8.25;

import { FHERC20 } from "fhenix-confidential-contracts/contracts/FHERC20.sol";

/// @notice FHERC20 representing a tokenized real-world asset (for demo)
/// @dev Balances are encrypted via FHE — no one can see holdings on-chain
contract ConfidentialRWAToken is FHERC20 {
    constructor()
        FHERC20("Tokenized Property Deed", "tPROPERTY", 6)
    {
        _mint(msg.sender, 1_000_000_000000); // 1M tokens (6 decimals)
    }
}
