export const CONTRACTS = {
  phantomLien: import.meta.env.VITE_PHANTOMLIEN_ADDRESS || '',
  lienResolver: import.meta.env.VITE_RESOLVER_ADDRESS || '',
  mockRWA: import.meta.env.VITE_MOCKRWA_ADDRESS || '',
}

export const PHANTOMLIEN_ABI = [
  'function submitCollateral(tuple(uint256 ctHash, uint8 securityZone, uint8 utype, bytes signature) _collateral, tuple(uint256 ctHash, uint8 securityZone, uint8 utype, bytes signature) _loan) external',
  'function checkEligibility(address borrower) external',
  'function decryptEligibility(address borrower) external',
  'function getDecryptedEligibility(address borrower) external view returns (bool result, bool ready)',
  'function hasPosition(address borrower) external view returns (bool)',
  'function isChecked(address borrower) external view returns (bool)',
  'function maxLTV() external view returns (uint64)',
  'event CollateralSubmitted(address indexed borrower)',
  'event EligibilityChecked(address indexed borrower)',
] as const
