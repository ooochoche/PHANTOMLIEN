# PhantomLien

**Confidential RWA Lending on Fhenix CoFHE**

---

## Table of Contents

1. [Overview](#overview)
2. [Problem](#problem)
3. [Solution](#solution)
4. [Why FHE](#why-fhe)
5. [Fhenix CoFHE Integration](#fhenix-cofhe-integration)
6. [Architecture](#architecture)
7. [Smart Contracts](#smart-contracts)
8. [Cross-Multiply LTV Trick](#cross-multiply-ltv-trick)
9. [Data Flow](#data-flow)
10. [Access Control](#access-control)
11. [Frontend](#frontend)
12. [AI Agent](#ai-agent)
13. [Loan Pool & Composability](#loan-pool--composability)
14. [Testing](#testing)
15. [Deployment](#deployment)
16. [Project Structure](#project-structure)
17. [Roadmap](#roadmap)
18. [Existing Alternatives](#existing-alternatives)
19. [Technical Specifications](#technical-specifications)
20. [References](#references)

---

## Overview

PhantomLien is a confidential RWA lending protocol built on Fhenix CoFHE that solves a specific, real, and currently unsolved problem: institutions that want to borrow against tokenized real-world assets — property, invoices, trade receivables — cannot do so on any existing public blockchain without exposing their entire financial position to competitors, liquidation bots, and regulators simultaneously.

The protocol's core mechanic is simple to describe and novel to implement. A borrower encrypts their collateral value and loan request on the client side. The smart contract receives two opaque numbers it cannot read, runs a Loan-to-Value eligibility check using three FHE operations entirely on ciphertext, and produces a single encrypted boolean. That boolean — "Eligible" or "Not Eligible" — is the only thing that ever gets decrypted. The collateral value, loan amount, and computed LTV ratio never exist as plaintext on-chain, not during submission, not during computation, not after the result is known.

Think of it like a bank vault door with a combination lock, except the vault door can answer "yes, the combination is correct" without the lock mechanism ever seeing the actual combination. The check happens on the encrypted input directly.

An AI monitoring agent watches for collateral changes and autonomously re-triggers the FHE eligibility pipeline — no user interaction required. Loan disbursement flows through a composable LoanPool gated by the LienResolver's boolean output — the pool disburses stablecoins only when the FHE eligibility check passes, without ever accessing collateral or loan values. No existing protocol combines FHE-computed collateral checks, autonomous encrypted-state monitoring, and composable conditional lending in a single system.

**Stack**: Solidity 0.8.25 | Fhenix CoFHE | FHERC20 | Hardhat | React + Vite | ethers.js v6

---

## Problem

Public blockchains are transparent by design. Every state variable, every collateral deposit, every loan balance is readable by anyone with a block explorer. For simple token transfers, this is a feature. For institutional lending, it is a fatal constraint.

### A concrete scenario

Imagine a property developer in London. They hold a tokenized commercial building worth £10 million and need a £6.5 million construction loan — a 65% LTV, well within standard underwriting parameters. They go to deposit this collateral on a public RWA protocol. The moment they do, the following becomes visible to the entire world:

- The wallet address (linkable to their company via on-chain analytics)
- The collateral value: £10,000,000
- The loan amount: £6,500,000
- The LTV ratio: 65%, and the threshold at which liquidation triggers

Their rival developer now knows their exact leverage position. A liquidation bot sets an alert for the exact collateral price drop needed to push them into the danger zone and front-runs the liquidation auction. A GDPR regulator notes that personal financial data has been written permanently to an immutable public ledger with no possibility of erasure.

The developer does not proceed. This is the $30B+ institutional RWA market that currently refuses to participate in on-chain lending — not because the technology does not work, but because the privacy does not exist.

### The three failure modes of public RWA lending

**Competitive exposure.** A borrower's collateral position reveals their balance sheet in real time. For a real estate fund, this signals which assets are under pressure. For a trade finance company, it shows which invoices are being discounted and at what rates — information their suppliers, competitors, and counterparties would pay to know.

**Liquidation hunting.** On a public protocol, every loan position is a target. Liquidation bots continuously scan for positions approaching their threshold. Because both the collateral value and the liquidation threshold are public, the distance to liquidation is computable by anyone. During volatile markets, adversarial actors can coordinate to push collateral prices — particularly for illiquid RWA tokens — past the liquidation boundary and profit from the resulting auction.

**Regulatory impossibility.** GDPR Article 17 grants individuals the right to erasure of their personal data. An immutable public blockchain cannot satisfy this right when financial data is stored in plaintext. The GLBA and Regulation P require financial institutions to protect non-public personal information. MiCA tightens disclosure requirements while simultaneously demanding compliance controls. Regulators require lenders to *know* their borrowers — they do not require *broadcasting* that knowledge to the world. No compliance team at an institutional lender can sign off on a protocol that puts client financials on a permanent public ledger.

**The current workaround — and why it is insufficient.** Every existing RWA lending protocol (Centrifuge, Maple Finance, Goldfinch) resolves this by keeping sensitive data off-chain inside "data rooms" managed by trusted intermediaries — pool delegates, issuers, or backers who review financials in private and attest to creditworthiness on-chain. This is a functional patch, but it reintroduces the exact counterparty trust and centralization that decentralised finance was designed to remove. The institution is still exposing their financials to a third party, the third party is still a single point of failure, and the protocol is no longer trustless in any meaningful sense.

PhantomLien removes the trusted intermediary entirely. The smart contract itself is the underwriter, operating on encrypted data it cannot see.

---

## Solution

PhantomLien replaces the trusted intermediary with a trustless FHE computation. There is no data room, no pool delegate, no human reviewer. The contract computes on encrypted inputs and issues a cryptographic verdict.

### Flow

1. Borrower encrypts collateral and loan values client-side using the CoFHE public key
2. Encrypted values are submitted to the contract and stored as `euint64` handles — opaque ciphertext
3. The contract computes `loan * 100 <= collateral * maxLTV` entirely on encrypted data (3 FHE operations)
4. The result is stored as an encrypted boolean (`ebool`) — still ciphertext on-chain
5. Only the boolean is decrypted via threshold MPC — financial values remain encrypted permanently
6. LoanPool reads the boolean via LienResolver and disburses stablecoins to the borrower if eligible

No party — not the contract, not the CoFHE coprocessor, not the protocol operator — ever sees the collateral value, loan amount, or LTV ratio. The lender receives one bit of information: eligible or not.

### Privacy gradient

| Data | Borrower | Lender | Public Chain |
|---|---|---|---|
| Collateral value | Plaintext (own data) | Encrypted — inaccessible | Opaque ciphertext handle |
| Loan amount | Plaintext (own data) | Encrypted — inaccessible | Opaque ciphertext handle |
| LTV ratio | Computed locally | Never materialised | Never exists anywhere |
| Eligibility result | Full result | Boolean only | Opaque ciphertext handle |

The same financial event produces three completely different information surfaces depending on who is observing, enforced by cryptography rather than access control policies.

---

## Why FHE

The natural question is: why not use zero-knowledge proofs, multi-party computation, or trusted execution environments? Each of the three alternatives solves part of the problem. None of them solves it entirely for this use case. FHE is the only approach that keeps encrypted state persistent on-chain and allows the contract itself to re-compute on that state without user involvement.

| Technology | Core Approach | Why It Falls Short for RWA Lending |
|---|---|---|
| **ZK Proofs** | Prove a statement without revealing data | Computation happens off-chain. Borrower generates the proof. Contract cannot independently re-compute when conditions change. State is consumed, not persisted. |
| **MPC** | Multiple parties jointly compute | Requires interactive coordination between parties. High communication overhead. Not suited for smart contract execution without significant off-chain infrastructure. |
| **TEE** | Hardware-isolated enclaves | Hardware trust assumptions that institutional compliance teams explicitly reject. Side-channel attacks on TEE hardware (Spectre, Meltdown variants) are documented. Single point of failure if the enclave is compromised. |
| **FHE** | Compute directly on ciphertext | Computationally expensive — addressed by CoFHE's coprocessor model offloading work off-chain while preserving on-chain verifiability. |

### The ZK problem in detail — why it breaks for lending

The ZK analogy is instructive. A ZK proof is like getting a notary to certify a document: the notary stamps the outside of the sealed envelope to confirm the contents are valid, but the verification process requires you to open the envelope first, present the documents, then re-seal it. The stamp proves the document was legitimate at a specific moment. But if the document changes — if collateral value shifts, if an invoice is partially paid — the borrower must open the envelope again, go back to the notary, and get a new stamp. No stamp exists for the current state unless the borrower explicitly generates one.

In practice this means:
- When a borrower's collateral is revalued, they must generate a new ZK proof
- A monitoring agent cannot trigger a re-check — it can only check whether a proof exists, not compute a fresh one
- Encrypted values are not persistent — the proof is consumed and the underlying data is gone
- Other contracts cannot reference the encrypted state — there is nothing to reference

**What FHE gives us instead.** The contract holds the encrypted collateral value as a persistent on-chain object. It can run the LTV computation any time, without the borrower being present. When the AI agent detects a collateral update, it calls `checkEligibility()` and the contract re-runs the FHE operations on the encrypted state that is already there. No user, no new proof, no round-trip to the borrower. Encrypted state persists and is composable — `LienResolver` reads it directly, and any future contract can reference the same encrypted handle.

FHE is the only technology that makes the AI monitoring agent possible without user interaction, because it is the only technology where the computation lives inside the contract rather than outside it.

---

## Fhenix CoFHE Integration

Running FHE operations directly on the EVM is computationally infeasible at current hardware speeds. CoFHE resolves this by offloading the cryptographic work to specialised off-chain compute workers — the "coprocessor" — while keeping all state transitions verifiable on-chain. The developer experience is a standard Solidity call; the heavy lifting happens invisibly in the CoFHE engine.

Think of it as the relationship between a CPU and a GPU. The CPU (EVM) handles logic and state management. The GPU (CoFHE engine) handles the parallel mathematical operations that FHE requires. Results come back as handles that the EVM stores and passes around — the EVM never sees the plaintext, only pointers to encrypted results.

### CoFHE Pipeline

```
Client encrypts → On-chain event emitted → slimlistener picks up
                                                    ↓
                                           FHEOS Control Plane
                                                    ↓
                                           Input verification
                                                    ↓
                                           Engine Data Plane
                                                    ↓
                                           FHE computation
                                                    ↓
                                           Result handles published on-chain
```

### On-chain infrastructure

- **TaskManager** — entry point for FHE operation requests
- **ACL** — per-handle ciphertext permissions; controls who can decrypt what
- **CTRegistry** — maps ciphertext handles to their underlying hash references

### Decryption model

Decryption is asynchronous and threshold-secured. `FHE.decrypt()` sends a request to a threshold network where the decryption key is split across multiple parties via MPC. No single entity — not Fhenix, not the protocol operator, not the CoFHE worker — can decrypt unilaterally. The caller polls `FHE.getDecryptResultSafe()` until the result is available (~1–11 seconds on testnet).

This is the security property that makes the lender's boolean trustworthy: the boolean itself was produced by a computation that no individual party controlled, and its decryption required a distributed ceremony. The result is unforgeable.

### FHE operations used in PhantomLien

| Operation | Call | Purpose |
|---|---|---|
| Encrypt input | `FHE.asEuint64(InEuint64)` | Convert client-encrypted input struct to an on-chain handle |
| Multiply | `FHE.mul(euint64, euint64)` | `loan * 100` and `collateral * maxLTV` |
| Compare | `FHE.lte(euint64, euint64)` | `loan * 100 <= collateral * maxLTV` |
| Allow contract | `FHE.allowThis(handle)` | Contract retains read access for future computations |
| Allow sender | `FHE.allowSender(handle)` | Borrower can decrypt their own values client-side |
| Allow address | `FHE.allow(handle, addr)` | Grant specific external address permission |
| Request decrypt | `FHE.decrypt(ebool)` | Initiate threshold decryption ceremony |
| Poll result | `FHE.getDecryptResultSafe(ebool)` | Check if decryption ceremony is complete |

### Encrypted types

| Type | Usage |
|---|---|
| `euint64` | Collateral value, loan amount — encrypted 64-bit unsigned integer |
| `ebool` | Eligibility result — encrypted boolean |
| `InEuint64` | Client-side encrypted input struct carrying the ciphertext, security zone, type, and signature |

### What CoFHE enables for PhantomLien specifically

- The LTV check runs inside the smart contract, not off-chain where it could be tampered with
- Encrypted collateral and loan values persist on-chain as stable handles referenceable by other contracts
- Only the eligibility boolean is ever decrypted — the financial values are inaccessible permanently
- The ACL system enforces fine-grained, per-handle access: borrower can read their own values, lender can read only the boolean, public sees opaque handles
- LienResolver accesses PhantomLien's encrypted state directly to drive escrow decisions — composability without data leakage

---

## Architecture

```
┌─────────────────┐         ┌──────────────────────┐        ┌─────────────────┐
│   BORROWER      │         │   FHENIX CoFHE       │        │   LENDER        │
│                 │         │                      │        │                 │
│ ┌─────────────┐ │         │  ┌────────────────┐  │        │ ┌─────────────┐ │
│ │ React UI    │ │ submit  │  │ PhantomLien.sol│  │ lookup │ │ React UI    │ │
│ │ (Borrower   │─┼────────►│  │                │  │◄───────┼─│ (Lender     │ │
│ │  View)      │ │ encrypt │  │ euint64 collat │  │boolean │ │  View)      │ │
│ └─────────────┘ │         │  │ euint64 loan   │  │  only  │ └─────────────┘ │
│                 │         │  │ ebool eligible │  │        │                 │
│ @cofhe/sdk      │         │  └───────┬────────┘  │        │ getDecrypted    │
│ Client-side     │         │          │           │        │ Eligibility()   │
│ encryption      │         │  ┌───────▼────────┐  │        │ → (bool, bool)  │
└─────────────────┘         │  │ LienResolver   │  │        └─────────────────┘
                            │  │ .sol           │  │
                            │  │ isConditionMet │  │
                            │  └───────┬────────┘  │
                            └──────────┼───────────┘
                                       │
                            ┌──────────▼───────────┐
                            │   LoanPool.sol       │
                            │  if (conditionMet)   │
                            │    → disburse pUSD   │
                            └──────────────────────┘

┌─────────────────┐
│   AI AGENT      │
│                 │
│ Listens for:    │
│ CollateralUpdated ──► auto-triggers checkEligibility()
│ CollateralSubmitted  auto-triggers decryptEligibility()
│ EligibilityChecked   alerts when status transitions
└─────────────────┘
```

| Component | Role |
|---|---|
| **PhantomLien.sol** | Stores encrypted collateral and loan handles, computes LTV via FHE, manages encrypted eligibility state |
| **LienResolver.sol** | Composability bridge. Reads the decrypted eligibility boolean and exposes `isConditionMet()` for LoanPool and other downstream consumers |
| **ConfidentialRWAToken** (in `MockRWAToken.sol`) | FHERC20 "Tokenized Property Deed" (tPROPERTY, 6 decimals) — encrypted balances via FHE |
| **Frontend** | Three-view React app demonstrating the privacy gradient: Borrower (full access), Lender (boolean only), Public (opaque handles) |
| **AI Agent** | Autonomous off-chain watcher — detects collateral changes on-chain, re-runs the full FHE eligibility pipeline without user involvement, alerts on risk transitions |
| **Hardhat Tasks** | CLI tooling for deployment, collateral submission, and eligibility checking |

---

## Smart Contracts

### PhantomLien.sol

**State:**

```solidity
struct Position {
    euint64 collateralValue;   // FHE-encrypted — never plaintext on-chain
    euint64 loanAmount;        // FHE-encrypted — never plaintext on-chain
    ebool   eligible;          // FHE-encrypted eligibility boolean
    bool    exists;            // plaintext — position existence is not sensitive
    bool    checked;           // plaintext — computation status is not sensitive
}

uint64 public maxLTV;          // e.g. 75. Public threshold parameter — knowing the rule
                               // reveals nothing about any individual's position.
mapping(address => Position) private positions;
```

**Functions:**

| Function | Caller | Description |
|---|---|---|
| `submitCollateral(InEuint64, InEuint64)` | Borrower | Accepts client-encrypted inputs, converts to on-chain handles, sets ACL permissions |
| `checkEligibility(address)` | Anyone | Runs the encrypted LTV check (3 FHE ops). Callable by anyone — the AI agent uses this. No plaintext is revealed by calling it. |
| `updateCollateral(InEuint64)` | Position owner only | Updates encrypted collateral value. Resets `checked` flag to require re-verification. |
| `decryptEligibility(address)` | Anyone | Initiates the threshold MPC decryption ceremony for the eligibility boolean |
| `getDecryptedEligibility(address)` | Anyone | Polls decryption result. Returns `(bool result, bool ready)` — only the boolean, never the underlying values. |
| `hasPosition(address)` | Anyone | Whether a borrower has an active position |
| `isChecked(address)` | Anyone | Whether eligibility has been computed for a position |
| `getEligibility(address)` | Anyone | Returns the raw `ebool` handle — only decryptable by ACL-permissioned parties |

> **On open access functions:** `checkEligibility`, `decryptEligibility`, and `getDecryptedEligibility` are callable by anyone intentionally. Calling them reveals no sensitive information — they trigger computation on encrypted state or return a single boolean. Open access enables the AI monitoring agent to operate without special privileges.

**Events:**

| Event | Emitted When |
|---|---|
| `CollateralSubmitted(address indexed borrower)` | A borrower creates a new position |
| `EligibilityChecked(address indexed borrower)` | The FHE LTV computation completes |
| `CollateralUpdated(address indexed borrower)` | A borrower updates their collateral value |

### LienResolver.sol

The composability bridge between PhantomLien's cryptographic output and downstream lending logic. It asks a simple question: is this borrower currently eligible? It translates the FHE system's state into a boolean that the LoanPool — or any other consuming contract — can act on.

```solidity
function isConditionMet(address borrower) external view returns (bool) {
    if (!phantomLien.isChecked(borrower)) return false;
    (bool eligible, bool ready) = phantomLien.getDecryptedEligibility(borrower);
    if (!ready) return false;
    return eligible;
}
```

Returns `true` only when all four conditions are met: the borrower has a position, eligibility has been computed, the threshold decryption ceremony has completed, and the computed result was eligible. A false result from any condition safely blocks disbursement.

### ConfidentialRWAToken (MockRWAToken.sol)

FHERC20 token representing "Tokenized Property Deed" (tPROPERTY), 6 decimals, 1M initial supply with encrypted balances. Built on the `fhenix-confidential-contracts` FHERC20 standard, which provides encrypted balances (`euint64`), confidential transfers (`confidentialTransfer`), and operator-based approvals — no balance data is ever visible on-chain. Standard ERC20 functions (`transfer`, `approve`, `transferFrom`) revert to prevent accidental plaintext usage. This ensures end-to-end confidentiality: the collateral token itself has encrypted balances, not just the lending protocol's position data.

---

## Cross-Multiply LTV Trick

This is the most technically constrained part of the protocol and deserves a clear explanation, because the constraint is real and the solution is elegant.

### The problem: FHE division does not exist

The standard LTV formula is:

```
LTV = loan / collateral
Eligible if: loan / collateral <= maxLTV / 100
```

This requires dividing one encrypted value by another. `FHE.div()` in CoFHE only supports division by a plaintext constant — you cannot divide two encrypted values against each other. Attempting to compute `loan / collateral` where both are `euint64` handles is not supported.

### The solution: eliminate division with algebra

This is the same trick taught in secondary school algebra — "clearing fractions." If you have:

```
a / b <= c / d
```

...and all values are positive, you can multiply both sides by `b * d` to get:

```
a * d <= b * c
```

The division is gone. No fractions, no division, just two multiplications and a comparison.

Applied to the LTV check:

```
Standard:         loan / collateral <= maxLTV / 100
Cross-multiplied: loan * 100        <= collateral * maxLTV
```

Both formulas ask exactly the same question and produce exactly the same answer for all positive inputs. The cross-multiplied version requires only operations that FHE supports: two multiplications and one comparison.

```solidity
euint64 lhs = FHE.mul(pos.loanAmount, FHE.asEuint64(100));
euint64 rhs = FHE.mul(pos.collateralValue, FHE.asEuint64(maxLTV));
ebool result = FHE.lte(lhs, rhs);
```

Three FHE operations. No unsupported operations. The entire LTV check is computed on ciphertext.

**Worked example:**

- Collateral: £500,000 (encrypted), Loan: £300,000 (encrypted), maxLTV: 75
- `lhs = enc(300,000) * 100 = enc(30,000,000)` — all on ciphertext
- `rhs = enc(500,000) * 75 = enc(37,500,000)` — all on ciphertext
- `enc(30M) <= enc(37.5M)` → `enc(true)` → ELIGIBLE

All intermediate values remain encrypted throughout. Only the final boolean is decryptable.

> **Overflow note:** `euint64` can hold values up to ~1.8 × 10¹⁹. `loan * 100` requires the loan value to be below ~1.8 × 10¹⁷ to avoid overflow — comfortably above any realistic loan amount denominated in token base units (e.g., USDC at 6 decimals can represent up to ~$1.8 × 10¹¹ before overflow). For production, input validation should enforce a maximum loan value to prevent edge cases.

---

## Data Flow

```
1. CLIENT-SIDE ENCRYPTION
   Borrower inputs: Collateral £500K, Loan £300K
   @cofhe/sdk encrypts client-side → InEuint64 { ctHash, securityZone, utype, signature }
   The plaintext values never leave the borrower's browser.

2. ON-CHAIN SUBMISSION
   submitCollateral(encCollateral, encLoan)
   FHE.asEuint64() converts InEuint64 inputs → persistent euint64 handles
   FHE.allowThis() grants contract permission to compute with handles later
   FHE.allowSender() grants borrower permission to decrypt their own values
   On-chain storage: collateralValue = 0x7f3a8b... (NOT £500K)
                     loanAmount     = 0x9b2c3d... (NOT £300K)

3. FHE COMPUTATION
   checkEligibility(borrower) — callable by anyone, including the AI agent
   FHE.mul(loan, 100)       → encrypted lhs handle
   FHE.mul(collateral, 75)  → encrypted rhs handle
   FHE.lte(lhs, rhs)        → encrypted boolean handle
   CoFHE engine processes the mathematics off-chain on ciphertext.
   On-chain result: eligible = 0x4e1f2a... (NOT "true/false") | checked = true

4. ASYNC DECRYPTION
   decryptEligibility(borrower)
   FHE.decrypt(eligible) → threshold MPC decryption ceremony begins
   Multiple key-share holders must cooperate. No single party can decrypt alone.
   Latency: ~1–11 seconds on testnet

5. RESULT
   getDecryptedEligibility(borrower) → (true, true)
   Borrower sees:    ELIGIBLE — with full context of own values
   Lender sees:      ELIGIBLE — boolean only, no underlying data
   Public chain:     0x4e1f2a... — opaque handle, permanently unreadable without key shares

   NEVER DECRYPTED, EVER: collateral value, loan amount, LTV ratio, intermediate products
```

---

## Access Control

### FHE permission matrix

| Data | Contract permission | Borrower permission | Lender access | Public access |
|---|---|---|---|---|
| `collateralValue` | `allowThis` — used in computation | `allowSender` — can decrypt own value | None | Opaque handle only |
| `loanAmount` | `allowThis` — used in computation | `allowSender` — can decrypt own value | None | Opaque handle only |
| `eligible` | `allowThis` — stores result | `allowSender` — can decrypt result | Reads decrypted boolean via getter | Opaque handle only |

### Function access

| Function | Caller | Information revealed to caller |
|---|---|---|
| `submitCollateral()` | Borrower only | Nothing new — borrower already knows their own values |
| `checkEligibility()` | Anyone | Nothing — triggers computation on encrypted state |
| `decryptEligibility()` | Anyone | Nothing — initiates decryption ceremony |
| `getDecryptedEligibility()` | Anyone | One boolean: eligible or not |
| `hasPosition()` | Anyone | Whether a position exists (not sensitive) |
| `isChecked()` | Anyone | Whether computation has run (not sensitive) |

The trust model is fully trustless. The contract computes on data it cannot read. The CoFHE coprocessor processes ciphertext it cannot decrypt. The threshold decryption network requires multi-party cooperation. The lender receives exactly one bit. No privileged role, no admin key, no trusted intermediary exists anywhere in this pipeline.

---

## Frontend

Three-view React + Vite application that demonstrates the privacy gradient through direct experience. The point is not just to show the result — it is to make visible what each participant can and cannot see.

**Borrower View** — full access to own data
- Input forms for collateral value and loan amount
- Live LTV ratio bar with threshold marker at 75%
- Step-by-step progress tracker: Position Created → FHE Check → Threshold Decrypt → Result
- Full eligibility result with context

**Lender View** — boolean result only
- Address lookup bar for querying any borrower position
- Data table: borrower address | collateral (shows `FHE ENCRYPTED`) | loan (shows `FHE ENCRYPTED`) | threshold | eligibility result
- Split-panel card explicitly showing what the lender sees versus what is withheld — makes the privacy model tangible for a non-technical judge

**Public View** — opaque ciphertext handles
- Terminal-style display of raw contract storage
- Ciphertext handles with type badges (`euint64`, `ebool`)
- Animated glitch effect on the handles to visually communicate "unreadable"
- Summary of FHE operations performed

**Privacy level indicator** at the top of each view:
- Borrower: Full access (green)
- Lender: Result only (amber)
- Public: Encrypted only (red)

**Role-based onboarding (Wave 2):** On wallet connect, users select their role — Borrower or Lender. The UI adapts: borrowers see deposit collateral, request loan, check eligibility, repay loan. Lenders see deposit pUSD to pool, browse borrower eligibility, withdraw from pool. An explorer view remains accessible to both roles, showing raw on-chain encrypted data.

**Tech:** React 18, Vite, ethers.js v6, custom CSS with design tokens, DM Sans + JetBrains Mono.

---

## AI Agent

The AI monitoring agent is the component that most clearly demonstrates why FHE is architecturally necessary rather than merely preferable. No other privacy technology can support this pattern.

### What it does

An autonomous off-chain process that subscribes to PhantomLien's on-chain events. When a borrower's collateral changes — because an invoice was partially paid, because a property was revalued, because a commodity price moved — the agent independently re-runs the complete FHE eligibility pipeline:

1. Detects the `CollateralUpdated` event
2. Calls `checkEligibility(borrower)` — re-runs the encrypted LTV computation
3. Calls `decryptEligibility(borrower)` — initiates a fresh threshold decryption
4. Polls `getDecryptedEligibility(borrower)` until the result is ready
5. Compares against the previous status and alerts if the borrower has transitioned from eligible to ineligible

The agent does all of this without knowing the collateral value, the loan amount, or the computed LTV ratio at any point. It works entirely on the output side of the encryption: it triggers computation and reads the boolean result. This is a meaningful property — the agent is an autonomous risk monitor that is itself privacy-preserving.

### Why this is only possible with FHE

The analogy is a smoke detector. A smoke detector does not need to know the temperature of every room in a building — it just needs to know whether a specific threshold was crossed. It can raise an alarm without reading a thermometer. The AI agent is the same: it knows a threshold exists (75% LTV), it can trigger a re-check against that threshold at any time, and it receives a binary alert if the threshold is breached. It never needs to know where, numerically, the borrower sits.

With ZK proofs, this is impossible without user participation. A ZK proof is a one-time statement generated by the prover (the borrower). When collateral changes, only the borrower can generate the updated proof. A monitoring agent watching ZK-proof-based state can only observe whether a proof has been submitted — it cannot trigger a new verification. This means the entire class of autonomous, protocol-level risk monitoring requires either (a) the borrower to cooperate in real time, or (b) the encrypted state to be persistent and recomputable on-demand. FHE provides option (b).

```typescript
contract.on('CollateralUpdated', async (borrower) => {
    console.log(`[AGENT] Collateral updated for ${borrower} — re-running FHE eligibility check`)
    
    await contract.checkEligibility(borrower)
    await contract.decryptEligibility(borrower)
    
    // Poll for result — threshold MPC decryption takes 1–11s
    let ready = false
    while (!ready) {
        const [eligible, isReady] = await contract.getDecryptedEligibility(borrower)
        ready = isReady
        if (ready) {
            if (!eligible) {
                console.log(`[WARNING] Borrower ${borrower} is now INELIGIBLE — notify lender`)
                // Trigger lender notification webhook (Wave 3+)
            } else {
                console.log(`[OK] Borrower ${borrower} remains ELIGIBLE`)
            }
        }
        if (!ready) await sleep(2000)
    }
})
```

| Event | Agent response |
|---|---|
| `CollateralSubmitted` | Logs new position, registers borrower for ongoing tracking |
| `EligibilityChecked` | Logs computation result, updates tracked status |
| `CollateralUpdated` | Runs full eligibility re-check pipeline, alerts on status transition |

**Planned (Wave 3+):** Risk scoring based on eligibility transition history across multiple collateral updates. Multi-borrower portfolio-level monitoring. Lender notification webhooks on status changes. Encrypted health factor scoring using `FHE.mul` and `FHE.add` for more granular risk assessment without position disclosure.

---

## Loan Pool & Composability

LienResolver bridges PhantomLien's FHE-computed eligibility to the LoanPool, completing the lending lifecycle from collateral check through to fund disbursement.

The analogy here is a bonded escrow agent. In traditional property conveyancing, a solicitor holds funds in escrow and releases them when specific conditions are met. They do not need to understand the underlying transaction details — they need one thing: confirmation that the conditions have been satisfied. LienResolver is that confirmation. It translates a cryptographic computation result into the single boolean that the LoanPool needs.

```
PhantomLien.sol ──getDecryptedEligibility()──► LienResolver.sol ──isConditionMet()──► LoanPool.sol
   3 FHE ops                                    reads boolean                           disburses pUSD
```

```solidity
function isConditionMet(address borrower) external view returns (bool) {
    if (!phantomLien.isChecked(borrower)) return false;
    (bool eligible, bool ready) = phantomLien.getDecryptedEligibility(borrower);
    if (!ready) return false;
    return eligible;
}
```

### LoanPool architecture (Wave 2)

LoanPool is a straightforward stablecoin lending pool that accepts pUSD deposits from lenders and disburses loans to eligible borrowers. Its only integration with the FHE system is through `LienResolver.isConditionMet()` — it calls this single function before funding any loan. The pool never receives the collateral value, loan amount, or LTV ratio. It receives a boolean from the resolver and acts on it.

```solidity
function fundLoan(address borrower, uint256 amount) external {
    require(lienResolver.isConditionMet(borrower), "Borrower not eligible");
    // Transfer pUSD to borrower — loan amount is plaintext (not encrypted)
    stablecoin.transfer(borrower, amount);
}
```

Loan amounts are plaintext `uint256` denominated in pUSD. Only collateral values are FHE-encrypted. This is an intentional design decision: the loan amount is visible to the lender (they need to know how much they are lending), while the collateral backing that loan remains confidential. The privacy guarantee is about the collateral position, not the loan disbursement.

### The "privacy firewall" pattern

LienResolver establishes a composability pattern we call the "privacy firewall." Any contract — LoanPool, insurance protocols, credit scoring systems — can query `isConditionMet(borrower)` and receive a boolean answer without accessing any financial data. This enables an entire ecosystem of downstream contracts that make decisions based on FHE-computed eligibility without any privacy leakage:

- **LoanPool**: disburses pUSD if eligible
- **Insurance contracts**: provides coverage if collateral meets threshold
- **Credit scoring**: records eligibility history without position details
- **Cross-protocol composability**: other DeFi protocols reference PhantomLien's eligibility as a trust signal

---

## Testing

12 tests, all passing.

| Suite | Tests | What is covered |
|---|---|---|
| PhantomLien | 4 | Collateral submission, eligible LTV check, ineligible LTV check, collateral update and re-check |
| LienResolver | 2 | Resolver returns true when eligible, false when ineligible |
| Integration (E2E) | 3 | Full flow eligible end-to-end, full flow ineligible end-to-end, update to ineligible transition |
| Counter (template) | 3 | Starter template validation |

### Test scenarios

| Scenario | Inputs | Expected result |
|---|---|---|
| Eligible | £500K collateral, £300K loan → 60% LTV | ELIGIBLE (60% < 75%) |
| Ineligible | £200K collateral, £300K loan → 150% LTV | NOT ELIGIBLE (150% > 75%) |
| Transition | Start eligible, update collateral to £200K | Transitions to NOT ELIGIBLE |

The transition scenario is particularly important — it validates the core pattern that the AI agent depends on: that a position which was once eligible can become ineligible when collateral changes, and the protocol detects and surfaces this correctly.

### FHE testing

```typescript
const client = await hre.cofhe.createClientWithBatteries(signer)

const [encCollateral, encLoan] = await client
    .encryptInputs([Encryptable.uint64(500_000n), Encryptable.uint64(300_000n)])
    .execute()

// Assert encrypted values using CoFHE mock assertions
await hre.cofhe.mocks.expectPlaintext(eligibilityHandle, 1n)  // true = ELIGIBLE
await hre.cofhe.mocks.expectPlaintext(eligibilityHandle, 0n)  // false = NOT ELIGIBLE

// Advance time to simulate async decryption latency
await time.increase(15)
```

```bash
npx hardhat test
```

---

## Deployment

```bash
# Compile contracts
npx hardhat compile

# Deploy all three contracts (ConfidentialRWAToken + PhantomLien + LienResolver)
npx hardhat deploy-phantomlien --network arb-sepolia --ltv 75

# Submit encrypted collateral (encrypts inputs client-side before sending)
npx hardhat submit-collateral --collateral 500000 --loan 300000 --network arb-sepolia

# Run FHE eligibility check and decrypt result
npx hardhat check-eligibility --network arb-sepolia

# Start the AI monitoring agent
export PHANTOMLIEN_ADDRESS=0x...
export PRIVATE_KEY=0x...
export RPC_URL=https://sepolia-rollup.arbitrum.io/rpc
npx ts-node agent/monitor.ts

# Start the frontend
cd frontend && npm run dev
```

| Network | Chain ID | Status |
|---|---|---|
| Hardhat (local + CoFHE mocks) | 31337 | Development and testing |
| Ethereum Sepolia | 11155111 | Testnet |
| Arbitrum Sepolia | 421614 | Primary testnet target |

Contract addresses persist to `deployments/{network}.json`, automatically loaded by Hardhat tasks and the frontend.

---

## Project Structure

```
fhenix-buildathon/
├── contracts/
│   ├── PhantomLien.sol          # Core protocol — FHE collateral and LTV logic
│   ├── LienResolver.sol         # Composability bridge for LoanPool
│   ├── MockRWAToken.sol         # FHERC20 confidential RWA token
│   └── Counter.sol              # Starter template
├── test/
│   ├── PhantomLien.test.ts      # 4 unit tests
│   ├── LienResolver.test.ts     # 2 integration tests
│   ├── Integration.test.ts      # 3 end-to-end tests
│   └── Counter.test.ts          # Template tests
├── tasks/
│   ├── deploy-phantomlien.ts    # Full deployment script
│   ├── submit-collateral.ts     # Client-side encrypt and submit
│   ├── check-eligibility.ts     # FHE check and decrypt result
│   ├── utils.ts                 # Deployment address persistence
│   └── index.ts                 # Task exports
├── agent/
│   ├── monitor.ts               # Event listener and autonomous re-check pipeline
│   └── config.ts                # Agent configuration
├── frontend/
│   ├── src/
│   │   ├── App.tsx              # Sidebar shell with 3-view layout
│   │   ├── App.css              # Application styles
│   │   ├── index.css            # Design tokens
│   │   ├── config.ts            # Contract addresses and ABI
│   │   └── components/
│   │       ├── BorrowerView.tsx  # Full-access borrower interface
│   │       ├── LenderView.tsx    # Boolean-only lender interface
│   │       ├── PublicView.tsx    # Opaque ciphertext explorer
│   │       └── Logo.tsx          # PhantomLien logo (Phantom Shield)
│   ├── index.html
│   └── package.json
├── hardhat.config.ts
├── package.json
├── README.md                  # Project overview and setup guide
├── ROADMAP.md                 # Wave-by-wave building plan with technical specs
├── CHANGELOG.md               # Change history — prevents duplicate work
└── docs/
    └── PHANTOMLIEN.md         # Deep technical documentation (this file)
```

---

## Roadmap

The Fhenix buildathon runs five waves from March 20 to June 5, 2026. See [ROADMAP.md](../ROADMAP.md) for the full technical breakdown with contract specifications and task lists.

**Wave 1: Ideation (March 21–28)** — COMPLETE
- Core contracts: PhantomLien, LienResolver, ConfidentialRWAToken (FHERC20)
- Cross-multiply LTV trick — division-free FHE eligibility check
- 12 passing tests covering eligible, ineligible, and transition scenarios
- CLI tools: deploy, submit-collateral, check-eligibility
- Three-view React frontend demonstrating the privacy gradient
- Autonomous AI monitoring agent
- Full documentation

Wave 1 establishes the core thesis: FHE-computed collateral eligibility is technically feasible, composable with lending systems, and monitorable by autonomous agents — all without any plaintext financial data appearing on-chain at any stage.

**Wave 2: Core Protocol (March 30–April 6)**
- MockStablecoin (pUSD) for loan disbursement and repayment
- LoanPool: lender deposits, borrower loan funding gated by `LienResolver.isConditionMet()`
- Upgrade PhantomLien to accept real FHERC20 collateral via `confidentialTransferFrom()` with operator authorization (`setOperator`)
- Collateral locking/unlocking lifecycle — locked while loan is funded, unlocked on repayment
- Role-based frontend: borrower and lender onboarding with adaptive UI
- Full loan states: None -> Collateralized -> Eligible -> Funded -> Repaid

**Wave 3: Feature Expansion (April 8–May 8)**
- Multi-asset collateral: AssetRegistry with per-asset LTV thresholds (Treasuries 90%, Real Estate 70%, Invoices 65%)
- Additional FHERC20 tokens: tTREASURY, tINVOICE
- Encrypted price feeds and aggregate collateral valuation via `FHE.mul()` + `FHE.add()`
- Encrypted health factor and liquidation engine — triggers without exposing position
- AI agent upgrade: periodic health monitoring, auto-liquidation on unhealthy positions
- Complete loan lifecycle with interest accrual
- Testnet deployment on Arbitrum Sepolia

**Wave 4: Hardening & Polish (May 11–20)**
- Role-based access control (OpenZeppelin AccessControl): ADMIN, LIQUIDATOR, ORACLE roles
- Pause mechanism, parameter bounds checking, gas optimization
- Frontend: real-time position tracking, guided walkthrough for judges, "what's happening under the hood" explainers
- Comprehensive test suite with gas benchmarks and edge cases

**Wave 5: Launch Preparation (May 23–June 1)**
- Self-audit against FHE pitfalls (missing allowThis, permission leaks, gas waste)
- Final testnet deployment with verified source on block explorer
- Architecture diagram and security model documentation
- Comparison table: PhantomLien vs Maple/Centrifuge/Goldfinch (privacy advantage)
- 3-minute demo video
- Production readiness narrative for institutional adoption

### Beyond the buildathon

**V2 features:**
- Encrypted interest accrual: `FHE.mul(balance, rate)` + `FHE.add(balance, interest)` — the borrower sees interest accumulate, no one else does
- Encrypted liquidation engine: health factor computed on encrypted collateral, liquidation triggered without broadcasting position details to adversarial bots
- Multi-collateral vaults: aggregate encrypted collateral value via `FHE.add()` across multiple asset types in a single position
- On-chain encrypted credit scoring: verifiable repayment history without exposing individual transaction amounts

**Ecosystem integration:**
- PhantomLien eligibility state as composable collateral signal for downstream protocols
- Compliance-preserving institutional lending with auditor access via selective decryption — auditors receive a decryption key for specific positions under regulatory inquiry, without general protocol transparency
- RWA expansion: real estate mortgage pools, invoice financing at scale, supply chain trade finance, private credit markets

---

## Existing Alternatives

| Protocol | Privacy approach | Core limitation |
|---|---|---|
| **Centrifuge** | Off-chain via pool issuers in data rooms | Trusted intermediary reviews financials — protocol is not trustless |
| **Maple Finance** | Off-chain via pool delegates | Pool delegate sees all borrower financials — centralized underwriting |
| **Goldfinch** | Off-chain via backer consensus | Backers access financial data rooms — community-reviewed but not private |
| **Aave Arc** | Perimeter-based KYC whitelisting | Whitelisted users can see all on-chain data — privacy is about access, not encryption |
| **ZK-based approaches** | Off-chain proof generation | No persistent encrypted state, no autonomous re-computation, requires borrower presence for every state change |

PhantomLien is the first protocol to compute on encrypted collateral data inside the smart contract itself, with persistent encrypted state that other contracts can reference directly and that autonomous agents can trigger re-computation on without any user interaction or trust assumption. The combination of FHE computation + persistent encrypted state + autonomous monitoring + confidential settlement in a single composable system does not exist elsewhere.

---

## Technical Specifications

### Compiler and runtime

| Parameter | Value |
|---|---|
| Solidity | 0.8.25 |
| EVM target | Cancun |
| Node.js | >= 18 |
| ethers.js | v6 |
| React | 18 |

### Dependencies

| Package | Version | Purpose |
|---|---|---|
| `@fhenixprotocol/cofhe-contracts` | ^0.1.0 | FHE operations in Solidity — `euint64`, `ebool`, `FHE.*` |
| `@cofhe/hardhat-plugin` | 0.4.0 | FHE mock environment for local testing |
| `@cofhe/sdk` | 0.4.0 | Client-side encryption and input preparation |
| `@openzeppelin/contracts` | ^5.0.0 | Base contracts (used by FHERC20) |
| `fhenix-confidential-contracts` | 0.2.1 | FHERC20 confidential token standard |
| `hardhat` | ^2.22.19 | Development and testing framework |
| `ethers` | ^6.4.0 | Ethereum library |

### FHE operation costs per LTV check

| Operation | Count | EVM cost | Actual compute |
|---|---|---|---|
| `FHE.mul()` | 2 | Event emission only | CoFHE engine (off-chain) |
| `FHE.lte()` | 1 | Event emission only | CoFHE engine (off-chain) |
| `FHE.decrypt()` | 1 | Event emission only | Threshold MPC network |
| **Total** | **4** | **Minimal gas** | **Off-chain coprocessor** |

The EVM's role is state management and event emission. All cryptographic computation happens in the CoFHE engine. This is CoFHE's core design: EVM gas costs stay predictable; FHE costs scale with the coprocessor.

### Security properties

| Property | Mechanism |
|---|---|
| Data confidentiality | FHE public key encryption at input; threshold network required for any decryption |
| Computation integrity | FHE operations produce cryptographically verifiable encrypted results |
| Access control | Per-handle ACL via `FHE.allow*()` — each ciphertext has an explicit permission set |
| Threshold decryption | Multi-party MPC; decryption key is split — no single entity can decrypt |
| No plaintext leakage | Intermediate computation products (`loan * 100`, `collateral * maxLTV`) never exist as plaintext |
| Composability | Encrypted handles persist on-chain and are directly referenceable by other contracts |
| No admin privilege | No owner key, no upgrade proxy, no privileged role can access encrypted values |

---

## References

### Fhenix
- [Fhenix](https://www.fhenix.io/)
- [CoFHE Architecture](https://www.fhenix.io/blog/cofhe-architecture)
- [CoFHE Documentation](https://cofhe-docs.fhenix.zone)
- [Introducing CoFHE](https://www.fhenix.io/blog/introducing-cofhe-fhe-based-encryption-everywhere-with-a-single-line-of-code)
- [Fhenix + EigenLayer](https://www.fhenix.io/fhe-coprocessors-fhenix-eigenlayer-join-forces-for-next-gen-onchain-confidentiality/)
- [Fhenix on Arbitrum](https://blog.arbitrum.io/fhenix-private-computation/)
- [Privacy in DeFi: 2025 Landscape Recap](https://www.fhenix.io/blog/privacy-in-defi-2025-landscape-recap)

### FHE and confidential RWA
- [How FHE Enables Private Shared State — OpenZeppelin](https://www.openzeppelin.com/news/how-fully-homomorphic-encryption-enables-private-shared-state)
- [Confidential RWA Tokenisation — Optalysys](https://optalysys.com/confidential-rwa-tokenisation-blockchain-use-case/)
- [Redact CoFHE Overview](https://docs.redact.money/architecture/cofhe-overview)

---

*PhantomLien — Fhenix Buildathon on Akindo, March–June 2026.*
