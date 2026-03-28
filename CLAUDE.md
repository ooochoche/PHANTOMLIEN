# PhantomLien — Confidential RWA Lending Protocol

## What This Is
A Fhenix CoFHE buildathon project. Borrowers submit encrypted collateral values, the contract computes LTV eligibility using FHE (loan * 100 <= collateral * maxLTV), and loans disburse via ReinieraOS confidential escrow. No financial data is ever revealed on-chain.

## Tech Stack
- Solidity 0.8.25 (evmVersion: cancun)
- Fhenix CoFHE: `@fhenixprotocol/cofhe-contracts` for FHE ops, `@cofhe/sdk` for client-side encryption
- FHERC20: `fhenix-confidential-contracts` for confidential token standard (ConfidentialRWAToken)
- ReinieraOS SDK: `@reineira-os/sdk` for confidential escrow
- Hardhat + `@cofhe/hardhat-plugin` for testing with FHE mocks
- TypeScript, ethers.js v6, React + Vite

## FHE Patterns (CRITICAL — get these wrong and nothing works)
- Encrypted types: `euint64`, `ebool`, `eaddress` — import from `@fhenixprotocol/cofhe-contracts/FHE.sol`
- Convert input: `FHE.asEuint64(InEuint64 memory)` or `FHE.asEuint64(uint64)`
- Operations: `FHE.mul()`, `FHE.lte()`, `FHE.add()`, `FHE.sub()`, `FHE.select()`
- Access control: `FHE.allowThis(handle)`, `FHE.allowSender(handle)`, `FHE.allow(handle, addr)`
- Decryption (async): call `FHE.decrypt(ebool)` then poll `FHE.getDecryptResultSafe(ebool) returns (bool, bool)`
- Only call `allowThis` on values the contract needs to read later — NOT on intermediate computation values (wastes gas)

## Cross-Multiply LTV Trick
Instead of `loan/collateral <= maxLTV/100` (requires FHE division), compute:
`FHE.lte(FHE.mul(loan, FHE.asEuint64(100)), FHE.mul(collateral, FHE.asEuint64(maxLTV)))`
Only 3 FHE operations (2 mul, 1 lte). This is the core innovation.

## Testing
- Run: `npx hardhat test` (uses hardhat network with FHE mocks)
- Create cofhe client: `await hre.cofhe.createClientWithBatteries(signer)` (NOT `createClient`)
- Encrypt: `await client.encryptInputs([Encryptable.uint64(value)]).execute()`
- Assert FHE values: `await hre.cofhe.mocks.expectPlaintext(handle, expectedValue)`

## Task Pattern
- Tasks use `export * from './task-name'` in `tasks/index.ts` (NOT `import`)
- Save deployments: `saveDeployment(network.name, 'ContractName', address)` from `./utils`
- Load deployments: `getDeployment(network.name, 'ContractName')` from `./utils`

## File Ownership (Agent Teams)
Each agent owns specific files. DO NOT modify files owned by another agent.
- **contract-engineer**: `contracts/`, `test/PhantomLien.test.ts`, `test/LienResolver.test.ts`
- **tooling-engineer**: `tasks/deploy-phantomlien.ts`, `tasks/submit-collateral.ts`, `tasks/check-eligibility.ts`, `tasks/index.ts`
- **frontend-engineer**: `frontend/`
- **systems-engineer**: `agent/`, `test/Integration.test.ts`, `README.md`, `package.json` (scripts only)

## DO NOT TOUCH (Working Systems)
- `contracts/Counter.sol` — starter template, leave as-is
- `test/Counter.test.ts` — starter template tests
- `tasks/deploy-counter.ts`, `tasks/increment-counter.ts`, `tasks/reset-counter.ts` — starter tasks
- `tasks/utils.ts` — shared deployment helpers (read-only for all agents)
- `hardhat.config.ts` — configured correctly, do not modify

## DO NOT REDO (Completed Work)
Check `CHANGELOG.md` before starting any task. If it's already logged as done, skip it.

## CHANGELOG Rule
**Every change must be logged in `CHANGELOG.md` before committing.** Entry format: what changed, why, which files. This prevents agents from duplicating work.

## Implementation Plan
See `docs/superpowers/plans/2026-03-21-phantomlien.md` for the full 15-task plan.

## Commit Convention
`feat:`, `fix:`, `test:`, `docs:` prefixes. One commit per logical unit.
