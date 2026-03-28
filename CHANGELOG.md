# Changelog — PhantomLien

All changes must be documented here before committing. This prevents agents from re-fixing already-fixed bugs or revisiting solved issues.

Each entry: what changed, why, which files.

---

## [Upgrade] - Replace ERC20 with FHERC20 for Confidential RWA Token - 2026-03-25

### Changes
- Replaced `MockRWAToken` (plain OpenZeppelin ERC20) with `ConfidentialRWAToken` (extends `FHERC20` from `fhenix-confidential-contracts`)
- The collateral token now has encrypted balances (`euint64`), encrypted transfers (`confidentialTransfer`), and operator-based approvals — no financial data is exposed on-chain
- Installed `fhenix-confidential-contracts@0.2.1` as a dev dependency
- Updated deploy task to use the new contract name
- Updated integration test fixture to deploy `ConfidentialRWAToken`
- All 12 tests pass

### Why
- Judge feedback: use FHERC20 instead of plain ERC20 for end-to-end confidentiality
- A standard ERC20 exposes balances publicly, undermining the privacy guarantees of the FHE lending protocol

### Files
- `contracts/MockRWAToken.sol` — rewritten as `ConfidentialRWAToken` extending `FHERC20`
- `tasks/deploy-phantomlien.ts` — updated factory name and logs
- `test/Integration.test.ts` — updated fixture to use `ConfidentialRWAToken`
- `package.json` / `pnpm-lock.yaml` — added `fhenix-confidential-contracts`

---

## [Task 15] - Integration Test — Full End-to-End Flow - 2026-03-21

### Changes
- Created `test/Integration.test.ts` with 3 end-to-end tests:
  1. Submit -> check -> eligible -> resolver confirms (borrower with $500K collateral, $300K loan)
  2. Submit -> check -> ineligible -> resolver rejects (borrower with $200K collateral, $300K loan)
  3. Eligible -> update collateral -> ineligible -> resolver rejects (collateral drops from $500K to $200K)
- Tests deploy all 3 contracts (MockRWAToken, PhantomLien, LienResolver) via fixture
- Uses `time.increase(15)` after `decryptEligibility()` to handle mock async decrypt delay
- Uses `hre.cofhe.mocks.expectPlaintext(handle, 1n/0n)` for ebool assertions
- All 12 tests pass (3 Counter + 4 PhantomLien + 2 LienResolver + 3 Integration)

### Files
- `test/Integration.test.ts` — full flow integration test

---

## [Task 14] - Package Scripts + README - 2026-03-21

### Changes
- Added PhantomLien scripts to `package.json`:
  - `deploy-phantomlien` — deploy all contracts to arb-sepolia
  - `submit-collateral` — submit encrypted collateral to arb-sepolia
  - `check-eligibility` — check + decrypt eligibility on arb-sepolia
  - `agent:start` — run the AI monitoring agent via ts-node
  - `frontend:dev` — start the frontend dev server
- Replaced starter README with PhantomLien project README covering:
  - Problem statement (on-chain financial exposure)
  - Cross-multiply FHE trick explanation (3 operations)
  - ASCII architecture diagram
  - Setup, configuration, and deployment instructions
  - Full demo walkthrough (7 steps)
  - "What Each Participant Sees" comparison table
  - Fhenix buildathon judging alignment (FHE usage, innovation, applicability, privacy)

### Files
- `package.json` — added 5 PhantomLien scripts (scripts section only)
- `README.md` — complete project README

---

## [Task 9] - AI Monitoring Agent - 2026-03-21

### Changes
- Created `agent/config.ts` — loads env vars (RPC_URL, PHANTOMLIEN_ADDRESS, PRIVATE_KEY, POLL_INTERVAL_MS with 30s default)
- Created `agent/monitor.ts` — event-driven collateral health monitor:
  - Watches `CollateralUpdated` events and auto-triggers `checkEligibility()` + `decryptEligibility()`
  - Polls `getDecryptedEligibility()` up to 15 times (2s interval) for decrypt result
  - Logs warnings if borrower becomes ineligible after collateral change
  - Also watches `CollateralSubmitted` and `EligibilityChecked` events for informational logging
  - Graceful shutdown on SIGINT

### Files
- `agent/config.ts` — AgentConfig interface + loadConfig()
- `agent/monitor.ts` — main monitoring loop with ethers.js v6

---

## [Tasks 6-8] - Hardhat CLI Tasks for PhantomLien - 2026-03-21

### Changes
- Task 6: Created `tasks/deploy-phantomlien.ts` — deploys MockRWAToken, PhantomLien (configurable LTV, default 75%), and LienResolver in sequence. Saves all addresses via `saveDeployment()`.
- Task 7: Created `tasks/submit-collateral.ts` — encrypts collateral and loan values client-side using `hre.cofhe.createClientWithBatteries(signer)` + `Encryptable.uint64()`, then submits to PhantomLien contract.
- Task 8: Created `tasks/check-eligibility.ts` — triggers FHE LTV check, requests decryption, polls `getDecryptedEligibility()` up to 30 times (2s interval) until result is ready.
- Updated `tasks/index.ts` with exports for all three new tasks.

### Files
- `tasks/deploy-phantomlien.ts` — deployment task with optional `--ltv` param
- `tasks/submit-collateral.ts` — encryption + submission task with `--collateral` and `--loan` params
- `tasks/check-eligibility.ts` — LTV check + decrypt polling task with optional `--borrower` param
- `tasks/index.ts` — added 3 new exports

### Verification
- `npx hardhat compile` — succeeds, all tasks load without errors

---

## [Tasks 10-13] - Frontend — React App with 3-View Toggle - 2026-03-21

### Changes
- Task 10: Scaffolded `frontend/` with Vite + React 18 + TypeScript + ethers.js v6
  - Created `config.ts` with PHANTOMLIEN_ABI and contract address env vars
- Task 11: Built `BorrowerView.tsx` with collateral/loan form, LTV preview, step-by-step
  FHE eligibility check flow (check position -> FHE LTV -> request decrypt -> poll result)
- Task 12: Built `LenderView.tsx` showing borrower lookup with encrypted fields hidden,
  displaying only the eligibility boolean. Built `PublicView.tsx` rendering a mock block
  explorer with FHE ciphertext handles and periodic glitch animation.
- Task 13: Built `App.tsx` shell with 3-way segmented toggle (Borrower/Lender/Public),
  MetaMask wallet connection, animated view indicator. Full dark theme CSS with
  DM Sans + JetBrains Mono typography, green/red eligibility, purple encrypted data accents.

### Files
- `frontend/package.json` — Vite, React, ethers deps
- `frontend/index.html`, `frontend/vite.config.ts` — Vite entry
- `frontend/tsconfig.json`, `frontend/tsconfig.app.json`, `frontend/tsconfig.node.json`
- `frontend/src/main.tsx` — React root
- `frontend/src/config.ts` — contract ABI + addresses
- `frontend/src/App.tsx` — app shell with view toggle + wallet
- `frontend/src/App.css` — full component styling (dark theme)
- `frontend/src/index.css` — global reset + typography
- `frontend/src/vite-env.d.ts` — window.ethereum types
- `frontend/src/components/BorrowerView.tsx`
- `frontend/src/components/LenderView.tsx`
- `frontend/src/components/PublicView.tsx`

### Verification
- All 4 commits created with `feat:` prefix
- No files outside `frontend/` were touched

---

## [Task 5] - MockRWAToken ERC20 - 2026-03-21

### Changes
- Created `MockRWAToken.sol` — simple ERC20 representing a tokenized real-world asset
- Token: "Tokenized Property Deed" (tPROPERTY), 6 decimals (matches USDC)
- Mints 1M tokens to deployer on construction

### Files
- `contracts/MockRWAToken.sol` — ERC20 with 6 decimals

### Verification
- `npx hardhat compile` — all 5 Solidity files compile successfully
- All 6 tests still pass

---

## [Task 4] - LienResolver + Decrypt Functions - 2026-03-21

### Changes
- Added `decryptEligibility()` to PhantomLien — triggers async FHE.decrypt on the ebool eligibility
- Added `getDecryptedEligibility()` to PhantomLien — reads decrypted result via FHE.getDecryptResultSafe
- Created `LienResolver.sol` — condition resolver for ReinieraOS escrow
  - `isConditionMet(borrower)` returns true only when borrower is checked, decrypt is ready, and eligible
- Tests use `time.increase(15)` to advance past mock async decrypt offset
- Key learning: mock TaskManager adds `(block.timestamp % 10) + 1` seconds delay to decrypt results

### Files
- `contracts/PhantomLien.sol` — added decryptEligibility, getDecryptedEligibility
- `contracts/LienResolver.sol` — new contract with IPhantomLien interface and isConditionMet
- `test/LienResolver.test.ts` — tests for eligible and ineligible resolver flows

### Verification
- All 6 tests pass (4 PhantomLien + 2 LienResolver)

---

## [Task 3] - Collateral Update with Forced Recheck - 2026-03-21

### Changes
- Added `updateCollateral()` — allows borrower to update encrypted collateral value
- Sets `checked = false` to force recheck before eligibility can be read again
- Test verifies: submit eligible collateral, update to ineligible, recheck confirms ineligibility

### Files
- `contracts/PhantomLien.sol` — added updateCollateral function
- `test/PhantomLien.test.ts` — added Collateral Update describe block

### Verification
- Collateral update test passes (eligible -> update -> ineligible)

---

## [Task 2] - FHE LTV Check (Cross-Multiply) - 2026-03-21

### Changes
- Added `checkEligibility()` — computes `loan * 100 <= collateral * maxLTV` using 3 FHE operations (2 mul, 1 lte)
- Added `getEligibility()` — returns ebool handle for eligibility result
- Added `isChecked()` — returns whether eligibility has been computed
- Tests verify eligible case (60% LTV < 75% threshold) and ineligible case (150% LTV > 75% threshold)
- Note: `expectPlaintext` for ebool uses `1n`/`0n`, not `true`/`false`

### Files
- `contracts/PhantomLien.sol` — added checkEligibility, getEligibility, isChecked
- `test/PhantomLien.test.ts` — added LTV Check describe block with 2 tests

### Verification
- Both LTV check tests pass (eligible and ineligible cases)

---

## [Task 1] - PhantomLien Core Contract - 2026-03-21

### Changes
- Created `PhantomLien.sol` with `submitCollateral()` and `hasPosition()` functions
- Stores encrypted collateral and loan values using FHE `euint64` types
- Constructor takes `maxLTV` parameter (1-100)
- Emits `CollateralSubmitted` event on submission
- Created test for collateral submission with encrypted inputs
- Fixed Node.js v25 localStorage incompatibility with @cofhe/sdk zustand persist middleware
  - Root cause: Node v25 exposes `localStorage` global but `setItem`/`getItem` are non-functional without `--localstorage-file` flag
  - Fix: `test/setup.js` polyfills localStorage before any module loads; must be loaded via `node -r test/setup.js`
  - This is a pre-existing bug in the starter template (Counter encrypt test also fails)

### Files
- `contracts/PhantomLien.sol` — core contract with Position struct, submitCollateral, hasPosition
- `test/PhantomLien.test.ts` — test for encrypted collateral submission
- `test/setup.js` — localStorage polyfill for Node.js v25+
- `test/setup.ts` — TypeScript version of the polyfill
- `.mocharc.yml` — mocha config (note: for hardhat tests, use `node -r test/setup.js` instead)

### Verification
- Test passes: `node -r test/setup.js <hardhat-bootstrap-path> test test/PhantomLien.test.ts`

---

## [Setup] - Project Scaffolding - 2026-03-21

### Changes
- Initialized from `cofhe-hardhat-starter` template
- Added `@reineira-os/sdk` dependency for confidential escrow
- Created implementation plan: `docs/superpowers/plans/2026-03-21-phantomlien.md`
- Set up agent team structure: CLAUDE.md + 4 agent configs in `.claude/agents/`

### Files
- `package.json` — added @reineira-os/sdk
- `CLAUDE.md` — project-wide context for all agents
- `.claude/agents/contract-engineer.md`
- `.claude/agents/tooling-engineer.md`
- `.claude/agents/frontend-engineer.md`
- `.claude/agents/systems-engineer.md`
- `.claude/settings.json` — agent teams enabled + permission whitelist
- `CHANGELOG.md` — this file

### Verification
- `npx hardhat compile` — existing Counter contracts compile fine
- `npx hardhat test` — existing Counter tests pass
