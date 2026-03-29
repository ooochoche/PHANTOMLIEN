# PhantomLien Roadmap

> Confidential RWA Lending Protocol — Fhenix CoFHE Buildathon

## Current Status: Wave 1 Complete

---

## Wave 1: Ideation (March 21–28)

**Status:** COMPLETE

### Delivered
- [x] PhantomLien.sol — encrypted LTV check using cross-multiply trick (3 FHE ops)
- [x] ConfidentialRWAToken.sol — FHERC20 tokenized property deed (tPROPERTY)
- [x] LienResolver.sol — condition resolver for escrow composability
- [x] Frontend — React+Vite with BorrowerView, LenderView, PublicView
- [x] Integration tests — full submit → check → decrypt flow
- [x] Hardhat tasks — deploy, submit-collateral, check-eligibility
- [x] AI monitoring agent — collateral health checker

### Known Gaps Carried Forward
- PhantomLien accepts raw encrypted numbers, not actual FHERC20 tokens
- No loan disbursement mechanism
- No collateral locking/unlocking
- ConfidentialRWAToken deployed but disconnected from PhantomLien
- ReinieraOS SDK has no public documentation — needs replacement

---

## Wave 2: Core Protocol (March 30 – April 6)

**Status:** NOT STARTED

**Goal:** Transform from encrypted-numbers demo to real token collateral lending.

### New Contracts

#### 1. MockStablecoin.sol
- Simple OpenZeppelin ERC20 ("PhantomUSD", "pUSD", 6 decimals)
- Mints initial supply to deployer
- Used for loan disbursement and repayment

#### 2. LoanPool.sol (replaces ReinieraOS dependency)
- Accepts pUSD deposits from lenders via standard `deposit(uint256 amount)`
- `fundLoan(address borrower, uint256 amount)` — disburses pUSD to eligible borrowers
- Gated by `LienResolver.isConditionMet(borrower)` — only funds if FHE eligibility passes
- `repayLoan(uint256 amount)` — borrower repays pUSD to pool
- Tracks total pool liquidity and per-lender deposits
- Events: `LenderDeposited`, `LoanFunded`, `LoanRepaid`

### Contract Upgrades

#### 3. Upgrade PhantomLien to accept FHERC20 collateral
- Replace `submitCollateral(InEuint64, InEuint64)` with `depositCollateral(address token, InEuint64 memory amount)`
- Use FHERC20 `confidentialTransferFrom()` to pull tokens into contract
- **Authorization:** FHERC20 uses operator pattern, NOT approve. Borrower must call `token.setOperator(phantomLienAddress, expiry)` before depositing
- Add `requestLoan(uint256 amount)` — plaintext loan amount (disbursed in pUSD)
- Track encrypted collateral: `mapping(address => euint64) collateralDeposits`
- Track plaintext loan: `mapping(address => uint256) loanAmounts` (loan is in pUSD, not encrypted)
- LTV check: `FHE.lte(FHE.mul(FHE.asEuint64(loanAmount * 100), FHE.asEuint64(1)), FHE.mul(collateral, FHE.asEuint64(maxLTV)))`
- Add `enum LoanStatus { None, Collateralized, Eligible, Funded, Repaid, Liquidated }`
- **All types stay `euint64`** — FHERC20 standardizes on euint64, not euint128

#### 4. Collateral locking/unlocking
- Collateral locked while `loanStatus == Funded`
- `withdrawCollateral()` only if `loanStatus == Repaid` or `loanStatus == None`
- On withdraw: `confidentialTransfer()` back to borrower

#### 5. Add faucet to ConfidentialRWAToken
- `faucet(address to, uint64 amount)` — mints tPROPERTY to test users
- Only needed for testnet/demo, guarded by owner

#### 6. Update LienResolver
- Remove ReinieraOS references from docs
- Reframe as composability interface for LoanPool
- Keep `isConditionMet()` — same interface, consumed by LoanPool instead of ReinieraOS

### Frontend

#### 7. Role selection and onboarding
- On first visit (no wallet connected): landing page explaining PhantomLien
- On wallet connect: user selects role — **"I'm a Borrower"** or **"I'm a Lender"**
- Role stored in local state (and optionally localStorage for persistence)
- UI adapts based on role:
  - **Borrower:** sees deposit collateral, request loan, check eligibility, repay loan
  - **Lender:** sees deposit pUSD to pool, browse borrower eligibility, withdraw from pool
- Explorer view remains accessible to both roles (shows on-chain encrypted data)
- Role can be switched via settings/navbar without reconnecting wallet

#### 8. Borrower flow updates
- "Deposit tPROPERTY tokens" flow with operator approval step (`setOperator`)
- Show encrypted collateral balance (FHERC20 indicator balance)
- Loan request interface with pUSD amount
- Loan status tracker: Collateralized → Eligible → Funded → Repaid

#### 9. Lender flow updates
- Deposit pUSD into LoanPool interface
- View pool liquidity and personal deposit balance
- Browse borrower eligibility (boolean only — no financial details visible)

### Tests
- Full flow: mint FHERC20 → setOperator → deposit → request loan → check LTV → fund loan via pool
- Collateral lock: verify `withdrawCollateral()` reverts while loan is funded
- Collateral unlock: verify withdraw works after repayment
- LoanPool: lender deposits pUSD → borrower gets funded → borrower repays

### Deliverable
- Working collateral deposit with real FHERC20 tokens
- Loan pool with pUSD disbursement
- Collateral locking/unlocking lifecycle
- Updated tests covering full flow

---

## Wave 3: Feature Expansion — Marathon (April 8 – May 8)

**Status:** NOT STARTED

**Goal:** Multi-asset support, health monitoring, liquidation, complete loan lifecycle.

### Week 1–2: Multi-Asset Collateral Manager

#### 1. AssetRegistry contract
- `registerAsset(address token, uint64 ltv, uint64 liquidationThreshold)`
- Per-asset LTV: Treasuries 90%, Real Estate 70%, Invoices 65%
- Admin-controlled asset whitelist
- Query: `getAssetParams(address token) returns (uint64 ltv, uint64 liqThreshold, bool active)`

#### 2. Additional FHERC20 tokens
- `ConfidentialTreasuryToken.sol` — "tTREASURY", 6 decimals, 90% LTV
- `ConfidentialInvoiceToken.sol` — "tINVOICE", 6 decimals, 65% LTV
- Same pattern as ConfidentialRWAToken, different names/symbols

#### 3. Multi-collateral PhantomLien
- Accept multiple FHERC20 tokens as collateral per borrower
- Track per-token deposits: `mapping(address => mapping(address => euint64))`
- Aggregate encrypted value: `totalCollateral = FHE.add(asset1Value, asset2Value)`
- LTV computed against aggregate using per-asset thresholds from AssetRegistry

#### 4. Encrypted price feeds
- Admin-set: `setAssetPrice(address token, InEuint64 memory price)`
- Price stored as `euint64`, never revealed on-chain
- Collateral value = `FHE.mul(depositAmount, encryptedPrice)`
- Document: "Production would use Chainlink PoR + confidential oracle adapters"

### Week 2–3: Health Factor & Liquidation

#### 5. Encrypted health factor
```solidity
// healthy if collateral * threshold >= loan * 100
ebool isHealthy = FHE.gte(
    FHE.mul(totalCollateral, FHE.asEuint64(liquidationThreshold)),
    FHE.mul(loanAmount, FHE.asEuint64(100))
);
```

#### 6. Liquidation trigger
- `checkHealth(address borrower)` — anyone can call, computes encrypted health
- `FHE.decrypt(isHealthy)` → async result
- `liquidate(address borrower)` — transfers collateral to liquidation pool, marks loan as Liquidated
- Innovation: liquidation without revealing positions — liquidator learns only "unhealthy", never the numbers

#### 7. AI agent upgrade
- Periodic `checkHealth()` for all active positions
- Poll `getDecryptResultSafe()` for health status
- Auto-trigger liquidation if unhealthy
- All without seeing actual collateral/loan values

### Week 3–4: Loan Lifecycle

#### 8. Full loan states
```
None → Collateralized → Eligible → Funded → Repaid / Liquidated
```
- `fundLoan(address borrower)` — pool transfers pUSD to borrower
- `repayLoan(uint256 amount)` — borrower repays pUSD (partial repayment ok)
- Track remaining debt: `loanAmounts[borrower] -= repayment`
- On full repay: status → Repaid, unlock collateral

#### 9. Interest accrual (simplified)
- Fixed interest rate per loan (e.g., 800 bps = 8% APR)
- Compute total debt: `totalDebt = principal + (principal * rateBps / 10000)`
- Interest is on plaintext loan amount (pUSD), not encrypted — keeps it simple
- Only collateral values are encrypted

### Frontend
- Multi-asset deposit (dropdown to select tPROPERTY / tTREASURY / tINVOICE)
- Health factor indicator (green/yellow/red based on decrypted boolean)
- Loan lifecycle progress: None → Collateralized → Eligible → Funded → Repaid
- Liquidation alerts
- Lender portfolio view (pool deposits, yield earned)

### Deliverable
- Multi-asset collateral with per-asset LTV
- Health monitoring + liquidation on encrypted values
- Complete loan lifecycle: deposit → borrow → repay → withdraw
- AI agent as autonomous health monitor
- Testnet deployment on Arbitrum Sepolia

---

## Wave 4: Hardening & Polish (May 11–20)

**Status:** NOT STARTED

**Goal:** Security, UX polish, composability demonstration.

### Smart Contracts
- Role-based access control (OpenZeppelin AccessControl): ADMIN, LIQUIDATOR, ORACLE roles
- Pause mechanism for emergencies (OpenZeppelin Pausable)
- Parameter bounds checking on all admin functions
- Rich events: `LoanFunded`, `RepaymentMade`, `HealthChecked`, `LiquidationTriggered`
- Gas optimization: remove `allowThis` from intermediate FHE values, storage packing for non-encrypted fields
- Composability demo: external contracts query eligibility without seeing financials

### Frontend
- Real-time position tracking (event polling)
- Transaction history with status indicators
- Lender dashboard: yield tracking, pool utilization, risk metrics
- Guided walkthrough mode for judges (step-by-step demo)
- "What's happening under the hood" explainers at each step
- Side-by-side: "what chain sees" vs "what's actually stored"

### Testing
- Edge cases: zero collateral, max euint64 values, re-deposit after withdraw
- Multi-user: multiple borrowers, competing liquidations
- Gas benchmarks: document FHE operation costs per function

### Deliverable
- Hardened contracts with proper access control
- Polished frontend with guided walkthrough
- Comprehensive test suite with gas benchmarks

---

## Wave 5: Launch Preparation (May 23 – June 1)

**Status:** NOT STARTED

**Goal:** Production readiness narrative, documentation, demo.

### Smart Contracts
- Self-audit against common FHE pitfalls (missing allowThis, permission leaks, intermediate value gas waste)
- Final testnet deployment with verified source on block explorer
- Reproducible deployment scripts

### Documentation
- Architecture diagram: 5-layer system (Asset Tokenization → Collateral Management → Lending Logic → Access Control → Frontend)
- Security model: what FHE protects, trust assumptions, oracle dependencies
- Comparison table: PhantomLien vs Maple/Centrifuge/Goldfinch (privacy advantage)
- Roadmap to mainnet: what's needed post-buildathon (real oracles, audits, compliance)

### Demo
3-minute video showing:
1. Borrower deposits FHERC20 collateral (values encrypted)
2. LTV check on encrypted data (public sees only ciphertext handles)
3. Loan disbursed automatically on eligibility
4. Lender sees pass/fail only, never actual values
5. AI agent monitors health without seeing positions
6. Unhealthy position liquidated without revealing numbers

### Narrative
- Frame around institutional privacy: $10T+ RWA market
- FHE is the only technology enabling autonomous computation on persistent encrypted state
- AI agent pattern unique to FHE — ZK/MPC/TEE cannot do this

### Deliverable
- Production-ready narrative and documentation
- Demo video
- Final testnet deployment

---

## Technical Constraints (verified from source)

| Constraint | Detail |
|------------|--------|
| FHERC20 balance type | `euint64` — all contracts must use euint64, NOT euint128 |
| FHERC20 authorization | Operator pattern (`setOperator`), NOT approve/allowance |
| FHERC20 transfer | `confidentialTransfer()` / `confidentialTransferFrom()` — standard `transfer()` reverts |
| FHE division | `FHE.div()` only supports plaintext divisor — use cross-multiply trick |
| FHE async decrypt | `FHE.decrypt()` then poll `FHE.getDecryptResultSafe()` — not instant |
| Loan amounts | Plaintext uint256 (pUSD) — only collateral values are FHE-encrypted |

---

## Competitive Edge Summary

| Feature | PhantomLien | Traditional DeFi Lending |
|---------|-------------|--------------------------|
| Collateral visibility | Encrypted (FHE) | Public on-chain |
| LTV computation | On encrypted values | On plaintext |
| Liquidation exposure | Boolean only | Full position visible (MEV target) |
| AI monitoring | On encrypted state | On public data |
| Borrower privacy | Complete | None |

**The core argument:** No production RWA lending protocol offers position privacy. PhantomLien solves this with FHE, enabling institutional adoption of on-chain lending without exposing financial data.
