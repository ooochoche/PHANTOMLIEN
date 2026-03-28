# PhantomLien

**Prove You Qualify Without Revealing What You Own**

PhantomLien is a confidential RWA (Real-World Asset) lending protocol built on Fhenix CoFHE. Borrowers submit encrypted collateral and loan values, the smart contract computes LTV eligibility using Fully Homomorphic Encryption, and loans disburse via ReinieraOS confidential escrow. No financial data is ever revealed on-chain -- lenders see only a boolean: eligible or not.

---

## The Problem

Traditional DeFi lending protocols expose borrower financials on-chain. Every collateral deposit, loan amount, and liquidation threshold is publicly visible. This is a dealbreaker for institutional and high-net-worth borrowers who need privacy for:

- **Competitive intelligence** -- Rivals can front-run or exploit visible positions
- **Regulatory exposure** -- Public financial data creates compliance risk
- **Personal security** -- Visible wealth attracts targeted attacks

Existing privacy solutions (mixers, ZK proofs) either break composability or require the borrower to prove specific statements off-chain. PhantomLien takes a different approach: the contract itself computes on encrypted data.

## How It Works: The Cross-Multiply Trick

The core challenge is computing an LTV (Loan-to-Value) ratio on encrypted values. FHE supports multiplication and comparison, but **not division**. PhantomLien avoids division entirely using cross-multiplication:

Instead of:
```
loan / collateral <= maxLTV / 100     (requires division -- not supported in FHE)
```

PhantomLien computes:
```
loan * 100 <= collateral * maxLTV     (only multiplication + comparison)
```

This requires exactly **3 FHE operations**:
1. `FHE.mul(loan, 100)` -- encrypted multiplication
2. `FHE.mul(collateral, maxLTV)` -- encrypted multiplication
3. `FHE.lte(result1, result2)` -- encrypted comparison

The result is an encrypted boolean (`ebool`) that can be decrypted to reveal only whether the borrower qualifies -- without exposing the underlying collateral or loan values.

## Architecture

```
                    Borrower                         Lender
                       |                               |
            [encrypt collateral+loan]          [sees only: eligible/not]
                       |                               |
                       v                               v
              +-------------------+          +------------------+
              |   PhantomLien.sol |          |  LienResolver.sol|
              |                   |          |                  |
              | submitCollateral()| -------> | isConditionMet() |
              | checkEligibility()|          |                  |
              | decryptEligibility|          +------------------+
              +-------------------+                  |
                       |                             v
                [3 FHE ops on               ReinieraOS Escrow
                 encrypted data]            (loan disbursement)
                       |
                       v
              +-------------------+
              |  AI Monitor Agent |
              |                   |
              | Watches events    |
              | Auto-rechecks     |
              | Alerts on changes |
              +-------------------+
```

### Contracts

| Contract | Purpose |
|----------|---------|
| `PhantomLien.sol` | Core protocol. Stores encrypted collateral/loan, computes LTV via FHE cross-multiply, manages eligibility state |
| `LienResolver.sol` | ReinieraOS condition resolver. Reads decrypted eligibility boolean from PhantomLien |
| `ConfidentialRWAToken` (in `MockRWAToken.sol`) | FHERC20 confidential token representing a tokenized real-world asset (tPROPERTY, 6 decimals). Balances are FHE-encrypted. |

### Components

| Component | Purpose |
|-----------|---------|
| `agent/monitor.ts` | AI monitoring agent that watches CollateralUpdated events and auto-triggers rechecks |
| `frontend/` | React + Vite app with 3 views: Borrower (inputs), Lender (eligibility only), Public (encrypted handles) |
| `tasks/` | Hardhat tasks for deploy, submit-collateral, check-eligibility |

## Setup

### Prerequisites

- Node.js >= 18
- pnpm (or npm)
- A wallet with testnet ETH (Arbitrum Sepolia)

### Install

```bash
git clone <repo-url>
cd fhenix-buildathon
pnpm install
```

### Configure

Create a `.env` file:

```env
PRIVATE_KEY=your_wallet_private_key
ARBITRUM_SEPOLIA_RPC_URL=https://sepolia-rollup.arbitrum.io/rpc

# For the AI monitoring agent
RPC_URL=https://sepolia-rollup.arbitrum.io/rpc
PHANTOMLIEN_ADDRESS=deployed_contract_address
POLL_INTERVAL_MS=30000
```

### Compile and Test

```bash
pnpm compile
pnpm test
```

All 12 tests cover: collateral submission, LTV eligibility (eligible + ineligible), collateral update with recheck, resolver integration, and end-to-end flow.

### Deploy

```bash
pnpm deploy-phantomlien
```

### Start the AI Monitor

```bash
pnpm agent:start
```

### Start the Frontend

```bash
cd frontend && npm install
pnpm frontend:dev
```

## Demo Walkthrough

### 1. Deploy contracts

```bash
pnpm deploy-phantomlien
# Deploys ConfidentialRWAToken (FHERC20), PhantomLien (75% max LTV), and LienResolver
```

### 2. Submit encrypted collateral (eligible case)

```bash
pnpm submit-collateral -- --collateral 500000 --loan 300000
# $500K collateral, $300K loan -> LTV = 60% < 75% threshold
# Values are encrypted client-side before submission
```

### 3. Check eligibility

```bash
pnpm check-eligibility
# Runs 3 FHE operations on-chain (2 mul + 1 lte)
# Requests decryption, polls for result
# Output: ELIGIBLE
# Note: The lender sees ONLY this boolean
```

### 4. Submit ineligible collateral

```bash
pnpm submit-collateral -- --collateral 200000 --loan 300000
# $200K collateral, $300K loan -> LTV = 150% > 75% threshold
```

### 5. Check eligibility (ineligible case)

```bash
pnpm check-eligibility
# Output: NOT ELIGIBLE
```

### 6. Start the AI monitor

```bash
pnpm agent:start
# Watches for CollateralUpdated events
# Auto-triggers rechecks when collateral changes
# Alerts if borrower becomes ineligible
```

### 7. Use the frontend

```bash
pnpm frontend:dev
# Open http://localhost:5173
# Toggle between Borrower / Lender / Public views
```

## What Each Participant Sees

| Data Point | Borrower | Lender | Public Chain |
|------------|----------|--------|-------------|
| Collateral Value | $500,000 | ENCRYPTED | `0x7f3a...` (euint64 handle) |
| Loan Amount | $300,000 | ENCRYPTED | `0x9b2c...` (euint64 handle) |
| LTV Ratio | 60% | Hidden | Not computed in plaintext |
| Eligibility | ELIGIBLE | ELIGIBLE | `0x4e1f...` (ebool handle) |

## Fhenix Buildathon Judging Alignment

### Use of FHE (Fhenix CoFHE)

- All collateral and loan values stored as `euint64` encrypted types
- LTV computed entirely on encrypted data using `FHE.mul()` and `FHE.lte()`
- Only the eligibility boolean is ever decrypted -- financial values remain encrypted permanently
- Uses the cross-multiply trick to avoid FHE division (which is not supported)

### Technical Innovation

- **3-operation LTV check**: Cross-multiplication reduces encrypted LTV computation to just 2 multiplications and 1 comparison
- **AI monitoring agent**: Watches on-chain events and auto-triggers eligibility rechecks when collateral changes
- **ReinieraOS integration**: LienResolver bridges PhantomLien eligibility to confidential escrow for loan disbursement

### Real-World Applicability

- Institutional borrowers can prove creditworthiness without revealing portfolio size
- Lenders get cryptographic assurance of collateral adequacy without seeing the numbers
- Compatible with RWA tokenization workflows (real estate, securities, commodities)

### Privacy Guarantees

- Zero financial data on-chain -- all values are FHE-encrypted handles
- No trusted third party -- the smart contract computes on encrypted data directly
- Borrower controls their data -- only they can decrypt their own collateral/loan values
- Lender sees only the minimum necessary information: a boolean

## Tech Stack

- **Solidity 0.8.25** (evmVersion: cancun)
- **Fhenix CoFHE** -- `@fhenixprotocol/cofhe-contracts` for on-chain FHE operations
- **FHERC20** -- `fhenix-confidential-contracts` for confidential token standard
- **CoFHE SDK** -- `@cofhe/sdk` for client-side encryption
- **ReinieraOS SDK** -- `@reineira-os/sdk` for confidential escrow
- **Hardhat** + `@cofhe/hardhat-plugin` for development and testing with FHE mocks
- **TypeScript**, **ethers.js v6**, **React + Vite**

## Project Structure

```
contracts/
  PhantomLien.sol        # Core FHE collateral verification
  LienResolver.sol       # ReinieraOS escrow condition resolver
  MockRWAToken.sol       # FHERC20 confidential RWA token
agent/
  config.ts              # Agent environment configuration
  monitor.ts             # AI event monitor + auto-recheck
frontend/
  src/
    components/
      BorrowerView.tsx   # Borrower input form
      LenderView.tsx     # Lender eligibility display
      PublicView.tsx     # Public chain data view
    App.tsx              # App shell with view toggle
tasks/
  deploy-phantomlien.ts  # Deploy all contracts
  submit-collateral.ts   # Submit encrypted collateral
  check-eligibility.ts   # Check + decrypt eligibility
test/
  PhantomLien.test.ts    # Unit tests for core contract
  LienResolver.test.ts   # Unit tests for resolver
  Integration.test.ts    # End-to-end flow test
```

## License

MIT
