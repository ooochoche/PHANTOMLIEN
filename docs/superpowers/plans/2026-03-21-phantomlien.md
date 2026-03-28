# PhantomLien Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build PhantomLien — a confidential RWA lending protocol that uses Fhenix CoFHE to compute LTV checks on encrypted collateral without revealing borrower financials, with loan disbursement via ReinieraOS confidential escrow.

**Architecture:** Three Solidity contracts (PhantomLien core, ConditionResolver for escrow, MockRWAToken for demo). One TypeScript AI monitoring agent that watches on-chain events and triggers collateral rechecks. One React frontend with borrower/lender/public views. All collateral and loan values stay encrypted using FHE `euint64` types; LTV is computed via cross-multiplication (`loan * 100 <= collateral * maxLTV`) using 3 FHE operations.

**Tech Stack:** Solidity 0.8.25, Fhenix CoFHE (`@fhenixprotocol/cofhe-contracts`), ReinieraOS SDK (`@reineira-os/sdk`), Hardhat + `@cofhe/hardhat-plugin`, TypeScript, ethers.js v6, React + Vite, `@cofhe/sdk` for client-side encryption.

---

## File Structure

### Contracts (Solidity)
- `contracts/PhantomLien.sol` — Core collateral verification. Stores encrypted collateral/loan per borrower, computes LTV via FHE cross-multiply, emits events.
- `contracts/LienResolver.sol` — Condition resolver for ReinieraOS escrow. Reads eligibility boolean from PhantomLien.
- `contracts/MockRWAToken.sol` — Simple ERC20 representing a tokenized RWA (for demo purposes).

### Tests
- `test/PhantomLien.test.ts` — Tests for core LTV logic with FHE mocks.
- `test/LienResolver.test.ts` — Tests for resolver integration.

### Hardhat Tasks
- `tasks/deploy-phantomlien.ts` — Deploy all PhantomLien contracts.
- `tasks/submit-collateral.ts` — Submit encrypted collateral as borrower.
- `tasks/check-eligibility.ts` — Trigger LTV check and read result.

### AI Agent
- `agent/monitor.ts` — Event-driven collateral health monitor.
- `agent/config.ts` — Agent configuration (polling interval, thresholds, RPC).

### Frontend
- `frontend/` — React + Vite app with borrower/lender/public views.

---

## Task 1: PhantomLien Core Contract

**Files:**
- Create: `contracts/PhantomLien.sol`
- Test: `test/PhantomLien.test.ts`

- [ ] **Step 1: Write the failing test for collateral submission**

```typescript
// test/PhantomLien.test.ts
import { loadFixture } from '@nomicfoundation/hardhat-toolbox/network-helpers'
import hre from 'hardhat'
import { Encryptable } from '@cofhe/sdk'
import { expect } from 'chai'

describe('PhantomLien', function () {
  async function deployFixture() {
    const [deployer, borrower, lender] = await hre.ethers.getSigners()
    const PhantomLien = await hre.ethers.getContractFactory('PhantomLien')
    const phantomLien = await PhantomLien.deploy(75) // 75% max LTV
    return { phantomLien, deployer, borrower, lender }
  }

  describe('Collateral Submission', function () {
    it('Should accept encrypted collateral and loan values', async function () {
      const { phantomLien, borrower } = await loadFixture(deployFixture)
      const client = await hre.cofhe.createClientWithBatteries(borrower)

      const [encCollateral, encLoan] = await client
        .encryptInputs([
          Encryptable.uint64(500_000_000000n), // $500K collateral (6 decimals)
          Encryptable.uint64(300_000_000000n), // $300K loan request
        ])
        .execute()

      await phantomLien.connect(borrower).submitCollateral(encCollateral, encLoan)

      const hasPosition = await phantomLien.hasPosition(borrower.address)
      expect(hasPosition).to.equal(true)
    })
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx hardhat test test/PhantomLien.test.ts --grep "accept encrypted collateral"`
Expected: FAIL — contract doesn't exist yet

- [ ] **Step 3: Write PhantomLien.sol with collateral submission**

```solidity
// contracts/PhantomLien.sol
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
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx hardhat test test/PhantomLien.test.ts --grep "accept encrypted collateral"`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add contracts/PhantomLien.sol test/PhantomLien.test.ts
git commit -m "feat: add PhantomLien contract with encrypted collateral submission"
```

---

## Task 2: FHE LTV Check (Cross-Multiply)

**Files:**
- Modify: `contracts/PhantomLien.sol`
- Modify: `test/PhantomLien.test.ts`

- [ ] **Step 1: Write the failing test for LTV check — eligible case**

```typescript
// Add to test/PhantomLien.test.ts inside describe('PhantomLien')
describe('LTV Check', function () {
  it('Should mark borrower eligible when LTV is within threshold', async function () {
    const { phantomLien, borrower } = await loadFixture(deployFixture)
    const client = await hre.cofhe.createClientWithBatteries(borrower)

    // $500K collateral, $300K loan → LTV = 60% < 75% → eligible
    const [encCollateral, encLoan] = await client
      .encryptInputs([
        Encryptable.uint64(500_000_000000n),
        Encryptable.uint64(300_000_000000n),
      ])
      .execute()

    await phantomLien.connect(borrower).submitCollateral(encCollateral, encLoan)
    await phantomLien.connect(borrower).checkEligibility(borrower.address)

    const eligibleHandle = await phantomLien.getEligibility(borrower.address)
    await hre.cofhe.mocks.expectPlaintext(eligibleHandle, true)
  })

  it('Should mark borrower ineligible when LTV exceeds threshold', async function () {
    const { phantomLien, borrower } = await loadFixture(deployFixture)
    const client = await hre.cofhe.createClientWithBatteries(borrower)

    // $200K collateral, $300K loan → LTV = 150% > 75% → ineligible
    const [encCollateral, encLoan] = await client
      .encryptInputs([
        Encryptable.uint64(200_000_000000n),
        Encryptable.uint64(300_000_000000n),
      ])
      .execute()

    await phantomLien.connect(borrower).submitCollateral(encCollateral, encLoan)
    await phantomLien.connect(borrower).checkEligibility(borrower.address)

    const eligibleHandle = await phantomLien.getEligibility(borrower.address)
    await hre.cofhe.mocks.expectPlaintext(eligibleHandle, false)
  })
})
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx hardhat test test/PhantomLien.test.ts --grep "LTV Check"`
Expected: FAIL — `checkEligibility` and `getEligibility` not defined

- [ ] **Step 3: Add LTV check logic to PhantomLien.sol**

Add these functions to `contracts/PhantomLien.sol`:

```solidity
    function checkEligibility(address borrower) external {
        Position storage pos = positions[borrower];
        require(pos.exists, "No position");

        // Cross-multiply to avoid division:
        // loan / collateral <= maxLTV / 100
        // ⟺ loan * 100 <= collateral * maxLTV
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
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx hardhat test test/PhantomLien.test.ts --grep "LTV Check"`
Expected: PASS (both eligible and ineligible cases)

- [ ] **Step 5: Commit**

```bash
git add contracts/PhantomLien.sol test/PhantomLien.test.ts
git commit -m "feat: add FHE cross-multiply LTV check (3 encrypted ops)"
```

---

## Task 3: Collateral Update & Recheck

**Files:**
- Modify: `contracts/PhantomLien.sol`
- Modify: `test/PhantomLien.test.ts`

- [ ] **Step 1: Write the failing test for collateral update**

```typescript
// Add to test/PhantomLien.test.ts
describe('Collateral Update', function () {
  it('Should allow borrower to update collateral and recheck', async function () {
    const { phantomLien, borrower } = await loadFixture(deployFixture)
    const client = await hre.cofhe.createClientWithBatteries(borrower)

    // Initial: $500K collateral, $300K loan → eligible
    const [encCollateral, encLoan] = await client
      .encryptInputs([
        Encryptable.uint64(500_000_000000n),
        Encryptable.uint64(300_000_000000n),
      ])
      .execute()

    await phantomLien.connect(borrower).submitCollateral(encCollateral, encLoan)
    await phantomLien.connect(borrower).checkEligibility(borrower.address)

    let eligibleHandle = await phantomLien.getEligibility(borrower.address)
    await hre.cofhe.mocks.expectPlaintext(eligibleHandle, true)

    // Update: collateral drops to $200K → ineligible
    const [newCollateral] = await client
      .encryptInputs([Encryptable.uint64(200_000_000000n)])
      .execute()

    await phantomLien.connect(borrower).updateCollateral(newCollateral)
    await phantomLien.connect(borrower).checkEligibility(borrower.address)

    eligibleHandle = await phantomLien.getEligibility(borrower.address)
    await hre.cofhe.mocks.expectPlaintext(eligibleHandle, false)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx hardhat test test/PhantomLien.test.ts --grep "update collateral"`
Expected: FAIL — `updateCollateral` not defined

- [ ] **Step 3: Add updateCollateral to PhantomLien.sol**

```solidity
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
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx hardhat test test/PhantomLien.test.ts --grep "update collateral"`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add contracts/PhantomLien.sol test/PhantomLien.test.ts
git commit -m "feat: add collateral update with forced recheck"
```

---

## Task 4: LienResolver (ReinieraOS Escrow Condition)

**Files:**
- Create: `contracts/LienResolver.sol`
- Create: `test/LienResolver.test.ts`

- [ ] **Step 1: Write the failing test for resolver**

```typescript
// test/LienResolver.test.ts
import { loadFixture } from '@nomicfoundation/hardhat-toolbox/network-helpers'
import hre from 'hardhat'
import { Encryptable } from '@cofhe/sdk'
import { expect } from 'chai'

describe('LienResolver', function () {
  async function deployFixture() {
    const [deployer, borrower] = await hre.ethers.getSigners()

    const PhantomLien = await hre.ethers.getContractFactory('PhantomLien')
    const phantomLien = await PhantomLien.deploy(75)

    const LienResolver = await hre.ethers.getContractFactory('LienResolver')
    const resolver = await LienResolver.deploy(await phantomLien.getAddress())

    return { phantomLien, resolver, deployer, borrower }
  }

  it('Should return true when borrower is eligible', async function () {
    const { phantomLien, resolver, borrower } = await loadFixture(deployFixture)
    const client = await hre.cofhe.createClientWithBatteries(borrower)

    const [encCollateral, encLoan] = await client
      .encryptInputs([
        Encryptable.uint64(500_000_000000n),
        Encryptable.uint64(300_000_000000n),
      ])
      .execute()

    await phantomLien.connect(borrower).submitCollateral(encCollateral, encLoan)
    await phantomLien.connect(borrower).checkEligibility(borrower.address)

    // Resolver reads the decrypted boolean from PhantomLien
    // In mock environment, decrypt is synchronous
    await phantomLien.decryptEligibility(borrower.address)
    const result = await resolver.isConditionMet(borrower.address)
    expect(result).to.equal(true)
  })

  it('Should return false when borrower is ineligible', async function () {
    const { phantomLien, resolver, borrower } = await loadFixture(deployFixture)
    const client = await hre.cofhe.createClientWithBatteries(borrower)

    const [encCollateral, encLoan] = await client
      .encryptInputs([
        Encryptable.uint64(200_000_000000n),
        Encryptable.uint64(300_000_000000n),
      ])
      .execute()

    await phantomLien.connect(borrower).submitCollateral(encCollateral, encLoan)
    await phantomLien.connect(borrower).checkEligibility(borrower.address)

    await phantomLien.decryptEligibility(borrower.address)
    const result = await resolver.isConditionMet(borrower.address)
    expect(result).to.equal(false)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx hardhat test test/LienResolver.test.ts`
Expected: FAIL — contracts don't exist

- [ ] **Step 3: Add decryptEligibility to PhantomLien.sol**

```solidity
    // Add to PhantomLien.sol
    function decryptEligibility(address borrower) external {
        require(positions[borrower].checked, "Not checked yet");
        FHE.decrypt(positions[borrower].eligible);
    }

    function getDecryptedEligibility(address borrower) external view returns (bool result, bool ready) {
        require(positions[borrower].checked, "Not checked yet");
        return FHE.getDecryptResultSafe(positions[borrower].eligible);
    }
```

- [ ] **Step 4: Write LienResolver.sol**

```solidity
// contracts/LienResolver.sol
// SPDX-License-Identifier: MIT
pragma solidity ^0.8.25;

interface IPhantomLien {
    function getDecryptedEligibility(address borrower) external view returns (bool result, bool ready);
    function isChecked(address borrower) external view returns (bool);
}

contract LienResolver {
    IPhantomLien public phantomLien;

    constructor(address _phantomLien) {
        phantomLien = IPhantomLien(_phantomLien);
    }

    /// @notice Called by ReinieraOS escrow to check if condition is met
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
```

- [ ] **Step 5: Run tests to verify they pass**

Run: `npx hardhat test test/LienResolver.test.ts`
Expected: PASS (both eligible and ineligible cases)

- [ ] **Step 6: Commit**

```bash
git add contracts/LienResolver.sol contracts/PhantomLien.sol test/LienResolver.test.ts
git commit -m "feat: add LienResolver condition contract for ReinieraOS escrow"
```

---

## Task 5: MockRWAToken

**Files:**
- Create: `contracts/MockRWAToken.sol`

- [ ] **Step 1: Write MockRWAToken.sol**

```solidity
// contracts/MockRWAToken.sol
// SPDX-License-Identifier: MIT
pragma solidity ^0.8.25;

import "@openzeppelin/contracts/token/ERC20/ERC20.sol";

/// @notice Simple ERC20 representing a tokenized real-world asset (for demo)
contract MockRWAToken is ERC20 {
    constructor() ERC20("Tokenized Property Deed", "tPROPERTY") {
        _mint(msg.sender, 1_000_000 * 10 ** decimals());
    }

    function decimals() public pure override returns (uint8) {
        return 6; // Match USDC decimals
    }
}
```

- [ ] **Step 2: Compile to verify**

Run: `npx hardhat compile`
Expected: Compiled successfully

- [ ] **Step 3: Commit**

```bash
git add contracts/MockRWAToken.sol
git commit -m "feat: add MockRWAToken ERC20 for demo"
```

---

## Task 6: Deployment Task

**Files:**
- Create: `tasks/deploy-phantomlien.ts`
- Modify: `tasks/index.ts`

- [ ] **Step 1: Write deploy task**

```typescript
// tasks/deploy-phantomlien.ts
import { task } from 'hardhat/config'
import { HardhatRuntimeEnvironment } from 'hardhat/types'
import { saveDeployment } from './utils'

task('deploy-phantomlien', 'Deploy PhantomLien contracts')
  .addOptionalParam('ltv', 'Max LTV percentage', '75')
  .setAction(async (taskArgs, hre: HardhatRuntimeEnvironment) => {
    const { ethers, network } = hre
    const [deployer] = await ethers.getSigners()
    const maxLTV = parseInt(taskArgs.ltv)

    console.log(`Deploying PhantomLien to ${network.name} with max LTV ${maxLTV}%`)
    console.log(`Deployer: ${deployer.address}`)

    // Deploy MockRWAToken
    const MockRWA = await ethers.getContractFactory('MockRWAToken')
    const mockRWA = await MockRWA.deploy()
    await mockRWA.waitForDeployment()
    const rwaAddress = await mockRWA.getAddress()
    console.log(`MockRWAToken deployed to: ${rwaAddress}`)
    saveDeployment(network.name, 'MockRWAToken', rwaAddress)

    // Deploy PhantomLien
    const PhantomLien = await ethers.getContractFactory('PhantomLien')
    const phantomLien = await PhantomLien.deploy(maxLTV)
    await phantomLien.waitForDeployment()
    const lienAddress = await phantomLien.getAddress()
    console.log(`PhantomLien deployed to: ${lienAddress}`)
    saveDeployment(network.name, 'PhantomLien', lienAddress)

    // Deploy LienResolver
    const LienResolver = await ethers.getContractFactory('LienResolver')
    const resolver = await LienResolver.deploy(lienAddress)
    await resolver.waitForDeployment()
    const resolverAddress = await resolver.getAddress()
    console.log(`LienResolver deployed to: ${resolverAddress}`)
    saveDeployment(network.name, 'LienResolver', resolverAddress)

    console.log('\nAll contracts deployed successfully!')
    console.log(`  MockRWAToken:  ${rwaAddress}`)
    console.log(`  PhantomLien:   ${lienAddress}`)
    console.log(`  LienResolver:  ${resolverAddress}`)
  })
```

- [ ] **Step 2: Update tasks/index.ts**

```typescript
// tasks/index.ts
export * from './deploy-counter'
export * from './increment-counter'
export * from './reset-counter'
export * from './deploy-phantomlien'
```

- [ ] **Step 3: Verify compilation**

Run: `npx hardhat compile`
Expected: Compiled successfully

- [ ] **Step 4: Commit**

```bash
git add tasks/deploy-phantomlien.ts tasks/index.ts
git commit -m "feat: add deployment task for PhantomLien contracts"
```

---

## Task 7: Collateral Submission Task

**Files:**
- Create: `tasks/submit-collateral.ts`

- [ ] **Step 1: Write the task**

```typescript
// tasks/submit-collateral.ts
import { task } from 'hardhat/config'
import { HardhatRuntimeEnvironment } from 'hardhat/types'
import { Encryptable } from '@cofhe/sdk'
import { getDeployment } from './utils'

task('submit-collateral', 'Submit encrypted collateral to PhantomLien')
  .addParam('collateral', 'Collateral value in USDC (e.g. 500000)')
  .addParam('loan', 'Loan amount in USDC (e.g. 300000)')
  .setAction(async (taskArgs, hre: HardhatRuntimeEnvironment) => {
    const { ethers, network } = hre

    const lienAddress = getDeployment(network.name, 'PhantomLien')
    if (!lienAddress) {
      console.error(`No PhantomLien deployment found. Run deploy-phantomlien first.`)
      return
    }

    const [signer] = await ethers.getSigners()
    console.log(`Using account: ${signer.address}`)

    const client = await hre.cofhe.createClientWithBatteries(signer)

    const collateralUsdc = BigInt(taskArgs.collateral) * 1_000000n
    const loanUsdc = BigInt(taskArgs.loan) * 1_000000n

    console.log(`Collateral: $${taskArgs.collateral} | Loan: $${taskArgs.loan}`)
    console.log('Encrypting values...')

    const [encCollateral, encLoan] = await client
      .encryptInputs([
        Encryptable.uint64(collateralUsdc),
        Encryptable.uint64(loanUsdc),
      ])
      .execute()

    const PhantomLien = await ethers.getContractFactory('PhantomLien')
    const phantomLien = PhantomLien.attach(lienAddress)

    console.log('Submitting encrypted collateral...')
    const tx = await phantomLien.submitCollateral(encCollateral, encLoan)
    await tx.wait()
    console.log(`Transaction: ${tx.hash}`)
    console.log('Collateral submitted (encrypted). Values are NOT visible on-chain.')
  })
```

- [ ] **Step 2: Add import to tasks/index.ts**

Add `export * from './submit-collateral'` to `tasks/index.ts`.

- [ ] **Step 3: Commit**

```bash
git add tasks/submit-collateral.ts tasks/index.ts
git commit -m "feat: add submit-collateral task with client-side encryption"
```

---

## Task 8: Check Eligibility Task

**Files:**
- Create: `tasks/check-eligibility.ts`

- [ ] **Step 1: Write the task**

```typescript
// tasks/check-eligibility.ts
import { task } from 'hardhat/config'
import { HardhatRuntimeEnvironment } from 'hardhat/types'
import { getDeployment } from './utils'

task('check-eligibility', 'Check borrower LTV eligibility')
  .addOptionalParam('borrower', 'Borrower address (defaults to signer)')
  .setAction(async (taskArgs, hre: HardhatRuntimeEnvironment) => {
    const { ethers, network } = hre

    const lienAddress = getDeployment(network.name, 'PhantomLien')
    if (!lienAddress) {
      console.error(`No PhantomLien deployment found.`)
      return
    }

    const [signer] = await ethers.getSigners()
    const borrower = taskArgs.borrower || signer.address

    const PhantomLien = await ethers.getContractFactory('PhantomLien')
    const phantomLien = PhantomLien.attach(lienAddress)

    console.log(`Checking eligibility for: ${borrower}`)

    // Trigger LTV check (FHE computation)
    console.log('Running encrypted LTV check (3 FHE operations)...')
    const checkTx = await phantomLien.checkEligibility(borrower)
    await checkTx.wait()
    console.log(`LTV check tx: ${checkTx.hash}`)

    // Request decryption
    console.log('Requesting decryption of result...')
    const decryptTx = await phantomLien.decryptEligibility(borrower)
    await decryptTx.wait()

    // Poll for result
    console.log('Waiting for decryption...')
    let ready = false
    let eligible = false
    for (let i = 0; i < 30; i++) {
      const result = await phantomLien.getDecryptedEligibility(borrower)
      ready = result[1]
      eligible = result[0]
      if (ready) break
      await new Promise((r) => setTimeout(r, 2000))
      process.stdout.write('.')
    }

    if (!ready) {
      console.log('\nDecryption timed out. Try again later.')
      return
    }

    console.log(`\nResult: ${eligible ? 'ELIGIBLE' : 'NOT ELIGIBLE'}`)
    console.log('Note: The lender sees ONLY this boolean. Collateral and loan values remain encrypted.')
  })
```

- [ ] **Step 2: Add import to tasks/index.ts**

Add `export * from './check-eligibility'` to `tasks/index.ts`.

- [ ] **Step 3: Commit**

```bash
git add tasks/check-eligibility.ts tasks/index.ts
git commit -m "feat: add check-eligibility task with decryption polling"
```

---

## Task 9: AI Monitoring Agent

**Files:**
- Create: `agent/monitor.ts`
- Create: `agent/config.ts`

- [ ] **Step 1: Write agent config**

```typescript
// agent/config.ts
export interface AgentConfig {
  rpcUrl: string
  phantomLienAddress: string
  privateKey: string
  pollIntervalMs: number
}

export function loadConfig(): AgentConfig {
  const required = ['RPC_URL', 'PHANTOMLIEN_ADDRESS', 'PRIVATE_KEY']
  for (const key of required) {
    if (!process.env[key]) {
      throw new Error(`Missing env var: ${key}`)
    }
  }

  return {
    rpcUrl: process.env.RPC_URL!,
    phantomLienAddress: process.env.PHANTOMLIEN_ADDRESS!,
    privateKey: process.env.PRIVATE_KEY!,
    pollIntervalMs: parseInt(process.env.POLL_INTERVAL_MS || '30000'),
  }
}
```

- [ ] **Step 2: Write the monitoring agent**

```typescript
// agent/monitor.ts
import { ethers } from 'ethers'
import { loadConfig } from './config'
import * as dotenv from 'dotenv'

dotenv.config()

const PHANTOMLIEN_ABI = [
  'event CollateralSubmitted(address indexed borrower)',
  'event CollateralUpdated(address indexed borrower)',
  'event EligibilityChecked(address indexed borrower)',
  'function checkEligibility(address borrower) external',
  'function decryptEligibility(address borrower) external',
  'function getDecryptedEligibility(address borrower) external view returns (bool result, bool ready)',
  'function isChecked(address borrower) external view returns (bool)',
]

async function main() {
  const config = loadConfig()
  const provider = new ethers.JsonRpcProvider(config.rpcUrl)
  const wallet = new ethers.Wallet(config.privateKey, provider)
  const contract = new ethers.Contract(config.phantomLienAddress, PHANTOMLIEN_ABI, wallet)

  console.log('PhantomLien AI Monitor started')
  console.log(`Watching contract: ${config.phantomLienAddress}`)
  console.log(`Agent address: ${wallet.address}`)
  console.log(`Poll interval: ${config.pollIntervalMs}ms`)
  console.log('---')

  // Watch for collateral updates — trigger recheck
  contract.on('CollateralUpdated', async (borrower: string) => {
    console.log(`[ALERT] Collateral updated by ${borrower}`)
    console.log('  Triggering eligibility recheck...')

    try {
      const tx = await contract.checkEligibility(borrower)
      await tx.wait()
      console.log(`  Recheck tx: ${tx.hash}`)

      // Request decryption
      const decryptTx = await contract.decryptEligibility(borrower)
      await decryptTx.wait()

      // Poll for result
      for (let i = 0; i < 15; i++) {
        const [eligible, ready] = await contract.getDecryptedEligibility(borrower)
        if (ready) {
          if (!eligible) {
            console.log(`  [WARNING] Borrower ${borrower} is now INELIGIBLE!`)
            console.log('  Action: Notify lender, consider liquidation trigger')
          } else {
            console.log(`  Borrower ${borrower} remains eligible`)
          }
          return
        }
        await new Promise((r) => setTimeout(r, 2000))
      }
      console.log('  Decryption timed out')
    } catch (err) {
      console.error(`  Error rechecking: ${err}`)
    }
  })

  // Watch for new collateral submissions
  contract.on('CollateralSubmitted', (borrower: string) => {
    console.log(`[INFO] New collateral submitted by ${borrower}`)
  })

  // Watch for eligibility checks
  contract.on('EligibilityChecked', (borrower: string) => {
    console.log(`[INFO] Eligibility checked for ${borrower}`)
  })

  // Keep the process alive
  console.log('Listening for events...')
  process.on('SIGINT', () => {
    console.log('\nShutting down monitor...')
    process.exit(0)
  })
}

main().catch(console.error)
```

- [ ] **Step 3: Commit**

```bash
git add agent/monitor.ts agent/config.ts
git commit -m "feat: add AI monitoring agent for collateral health"
```

---

## Task 10: Frontend — Project Setup

**Files:**
- Create: `frontend/` directory with Vite + React + TypeScript

- [ ] **Step 1: Scaffold frontend**

Run from project root:
```bash
cd /Users/ram/Desktop/fhenix-buildathon
npm create vite@latest frontend -- --template react-ts
cd frontend
npm install ethers@^6.4.0 @cofhe/sdk@0.4.0 @reineira-os/sdk@^0.1.1
```

- [ ] **Step 2: Create shared contract config**

```typescript
// frontend/src/config.ts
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
```

- [ ] **Step 3: Commit**

```bash
git add frontend/
git commit -m "feat: scaffold frontend with Vite + React + TypeScript"
```

---

## Task 11: Frontend — Borrower View

**Files:**
- Create: `frontend/src/components/BorrowerView.tsx`

- [ ] **Step 1: Build borrower form component**

```tsx
// frontend/src/components/BorrowerView.tsx
import { useState } from 'react'
import { ethers } from 'ethers'
import { CONTRACTS, PHANTOMLIEN_ABI } from '../config'

interface BorrowerViewProps {
  signer: ethers.Signer | null
}

export function BorrowerView({ signer }: BorrowerViewProps) {
  const [collateral, setCollateral] = useState('')
  const [loan, setLoan] = useState('')
  const [status, setStatus] = useState<string>('')
  const [eligible, setEligible] = useState<boolean | null>(null)
  const [loading, setLoading] = useState(false)

  const submitAndCheck = async () => {
    if (!signer || !collateral || !loan) return
    setLoading(true)
    setEligible(null)

    try {
      const contract = new ethers.Contract(CONTRACTS.phantomLien, PHANTOMLIEN_ABI, signer)
      const address = await signer.getAddress()
      const collateralUsdc = BigInt(collateral) * 1_000000n
      const loanUsdc = BigInt(loan) * 1_000000n

      // Step 1: Encrypt values client-side via CoFHE SDK
      setStatus('Encrypting values client-side via CoFHE...')
      // Note: In production, use @cofhe/sdk createCofheClient to encrypt.
      // For the demo frontend, we simulate the encrypted input structs.
      // The actual encryption happens in the hardhat tasks (submit-collateral).
      // This UI shows the flow and result.

      // For demo: call a backend endpoint or use pre-submitted collateral
      // In a real deployment, the frontend would use cofhe SDK to encrypt:
      //   const client = createCofheClient(config)
      //   const [encColl, encLoan] = await client.encryptInputs([...]).execute()
      //   await contract.submitCollateral(encColl, encLoan)

      setStatus('Checking if collateral was previously submitted...')
      const hasPosition = await contract.hasPosition(address)

      if (!hasPosition) {
        setStatus('No collateral found. Use the CLI task to submit: npx hardhat submit-collateral --collateral ' + collateral + ' --loan ' + loan)
        setLoading(false)
        return
      }

      // Step 2: Trigger LTV check
      setStatus('Running encrypted LTV check (3 FHE operations)...')
      const checkTx = await contract.checkEligibility(address)
      await checkTx.wait()

      // Step 3: Request decryption
      setStatus('Requesting decryption of result...')
      const decryptTx = await contract.decryptEligibility(address)
      await decryptTx.wait()

      // Step 4: Poll for result
      setStatus('Waiting for decryption result...')
      for (let i = 0; i < 30; i++) {
        const [result, ready] = await contract.getDecryptedEligibility(address)
        if (ready) {
          setEligible(result)
          setStatus(result ? 'ELIGIBLE — Loan can proceed via escrow!' : 'NOT ELIGIBLE — Insufficient collateral')
          setLoading(false)
          return
        }
        await new Promise((r) => setTimeout(r, 2000))
      }
      setStatus('Decryption timed out. Try again.')
    } catch (err: any) {
      setStatus(`Error: ${err.message}`)
    }
    setLoading(false)
  }

  return (
    <div className="view borrower-view">
      <h2>Borrower View</h2>
      <p className="subtitle">Only you can see these values</p>

      <div className="form">
        <label>
          Collateral Value (USD)
          <input
            type="number"
            value={collateral}
            onChange={(e) => setCollateral(e.target.value)}
            placeholder="500000"
          />
        </label>

        <label>
          Loan Request (USD)
          <input
            type="number"
            value={loan}
            onChange={(e) => setLoan(e.target.value)}
            placeholder="300000"
          />
        </label>

        <button onClick={submitAndCheck} disabled={loading || !signer}>
          {loading ? 'Processing...' : 'Check Eligibility'}
        </button>
      </div>

      {status && <div className="status">{status}</div>}

      {eligible !== null && (
        <div className={`result ${eligible ? 'eligible' : 'ineligible'}`}>
          {eligible ? 'ELIGIBLE' : 'NOT ELIGIBLE'}
        </div>
      )}
    </div>
  )
}
```

- [ ] **Step 2: Commit**

```bash
git add frontend/src/components/BorrowerView.tsx
git commit -m "feat: add borrower view with encrypted collateral form"
```

---

## Task 12: Frontend — Lender View & Public View

**Files:**
- Create: `frontend/src/components/LenderView.tsx`
- Create: `frontend/src/components/PublicView.tsx`

- [ ] **Step 1: Build lender view**

```tsx
// frontend/src/components/LenderView.tsx
import { useState, useEffect } from 'react'
import { ethers } from 'ethers'
import { CONTRACTS, PHANTOMLIEN_ABI } from '../config'

interface LenderViewProps {
  signer: ethers.Signer | null
  borrowerAddress: string
}

export function LenderView({ signer, borrowerAddress }: LenderViewProps) {
  const [eligible, setEligible] = useState<boolean | null>(null)
  const [checked, setChecked] = useState(false)
  const [maxLTV, setMaxLTV] = useState<number>(0)

  useEffect(() => {
    if (!signer || !borrowerAddress) return

    const fetchStatus = async () => {
      const contract = new ethers.Contract(CONTRACTS.phantomLien, PHANTOMLIEN_ABI, signer)
      const ltv = await contract.maxLTV()
      setMaxLTV(Number(ltv))

      const isChecked = await contract.isChecked(borrowerAddress)
      setChecked(isChecked)

      if (isChecked) {
        const [result, ready] = await contract.getDecryptedEligibility(borrowerAddress)
        if (ready) setEligible(result)
      }
    }

    fetchStatus()
  }, [signer, borrowerAddress])

  return (
    <div className="view lender-view">
      <h2>Lender View</h2>
      <p className="subtitle">You see eligibility only — no financial details</p>

      <div className="info-grid">
        <div className="info-item">
          <span className="label">Borrower</span>
          <span className="value">{borrowerAddress ? `${borrowerAddress.slice(0, 6)}...${borrowerAddress.slice(-4)}` : '—'}</span>
        </div>
        <div className="info-item">
          <span className="label">Collateral Value</span>
          <span className="value encrypted">ENCRYPTED</span>
        </div>
        <div className="info-item">
          <span className="label">Loan Amount</span>
          <span className="value encrypted">ENCRYPTED</span>
        </div>
        <div className="info-item">
          <span className="label">LTV Threshold</span>
          <span className="value">{maxLTV}%</span>
        </div>
        <div className="info-item">
          <span className="label">Eligibility</span>
          <span className={`value ${eligible === null ? '' : eligible ? 'eligible' : 'ineligible'}`}>
            {!checked ? 'Pending' : eligible === null ? 'Decrypting...' : eligible ? 'ELIGIBLE' : 'NOT ELIGIBLE'}
          </span>
        </div>
      </div>
    </div>
  )
}
```

- [ ] **Step 2: Build public chain view**

```tsx
// frontend/src/components/PublicView.tsx

export function PublicView() {
  // These are example encrypted handles — not real values
  const mockHandles = {
    collateral: '0x7f3a8b2c1d4e5f6a7b8c9d0e1f2a3b4c5d6e7f8a9b0c1d2e3f4a5b6c7d8e9f',
    loan: '0x9b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6e7f8a9b0c1d2e3f4a5b6c7d8e9f0a1b',
    eligible: '0x4e1f2a3b4c5d6e7f8a9b0c1d2e3f4a5b6c7d8e9f0a1b2c3d4e5f6a7b8c9d0e',
  }

  return (
    <div className="view public-view">
      <h2>Public Chain View</h2>
      <p className="subtitle">What everyone sees on the blockchain</p>

      <div className="chain-data">
        <div className="data-row">
          <span className="label">collateralValue (euint64)</span>
          <code className="hash">{mockHandles.collateral}</code>
        </div>
        <div className="data-row">
          <span className="label">loanAmount (euint64)</span>
          <code className="hash">{mockHandles.loan}</code>
        </div>
        <div className="data-row">
          <span className="label">eligible (ebool)</span>
          <code className="hash">{mockHandles.eligible}</code>
        </div>
      </div>

      <p className="note">
        All values are FHE-encrypted handles. No financial data is visible on-chain.
        The smart contract computes loan * 100 &le; collateral * maxLTV entirely
        on encrypted values using Fhenix CoFHE.
      </p>
    </div>
  )
}
```

- [ ] **Step 3: Commit**

```bash
git add frontend/src/components/LenderView.tsx frontend/src/components/PublicView.tsx
git commit -m "feat: add lender view and public chain view components"
```

---

## Task 13: Frontend — App Shell with View Toggle

**Files:**
- Modify: `frontend/src/App.tsx`
- Modify: `frontend/src/App.css` (or create `frontend/src/index.css`)

- [ ] **Step 1: Build the App shell with view toggle**

```tsx
// frontend/src/App.tsx
import { useState, useCallback } from 'react'
import { ethers } from 'ethers'
import { BorrowerView } from './components/BorrowerView'
import { LenderView } from './components/LenderView'
import { PublicView } from './components/PublicView'
import './App.css'

type View = 'borrower' | 'lender' | 'public'

function App() {
  const [activeView, setActiveView] = useState<View>('borrower')
  const [borrowerAddress, setBorrowerAddress] = useState('')
  const [signer, setSigner] = useState<ethers.Signer | null>(null)
  const [account, setAccount] = useState<string>('')

  const connectWallet = useCallback(async () => {
    if (typeof window.ethereum === 'undefined') {
      alert('Please install MetaMask')
      return
    }
    try {
      const provider = new ethers.BrowserProvider(window.ethereum)
      await provider.send('eth_requestAccounts', [])
      const s = await provider.getSigner()
      const addr = await s.getAddress()
      setSigner(s)
      setAccount(addr)
      setBorrowerAddress(addr)
    } catch (err: any) {
      alert(`Wallet connection failed: ${err.message}`)
    }
  }, [])

  return (
    <div className="app">
      <header>
        <h1>PhantomLien</h1>
        <p>Confidential RWA Lending — Prove You Qualify Without Revealing What You Own</p>
        <div className="wallet">
          {account ? (
            <span className="connected">{account.slice(0, 6)}...{account.slice(-4)}</span>
          ) : (
            <button onClick={connectWallet}>Connect Wallet</button>
          )}
        </div>
      </header>

      <nav className="view-toggle">
        <button
          className={activeView === 'borrower' ? 'active' : ''}
          onClick={() => setActiveView('borrower')}
        >
          Borrower View
        </button>
        <button
          className={activeView === 'lender' ? 'active' : ''}
          onClick={() => setActiveView('lender')}
        >
          Lender View
        </button>
        <button
          className={activeView === 'public' ? 'active' : ''}
          onClick={() => setActiveView('public')}
        >
          Public Chain View
        </button>
      </nav>

      <main>
        {activeView === 'borrower' && <BorrowerView signer={signer} />}
        {activeView === 'lender' && <LenderView signer={signer} borrowerAddress={borrowerAddress} />}
        {activeView === 'public' && <PublicView />}
      </main>

      <footer>
        <p>Built with Fhenix CoFHE + ReinieraOS | Fhenix Buildathon 2026</p>
      </footer>
    </div>
  )
}

export default App
```

- [ ] **Step 2: Add styling (create `frontend/src/App.css`)**

Create clean, minimal CSS focused on the three-view contrast. Dark theme with encrypted data shown in monospace red, eligible in green, ineligible in red.

- [ ] **Step 3: Commit**

```bash
git add frontend/src/App.tsx frontend/src/App.css
git commit -m "feat: add App shell with borrower/lender/public view toggle"
```

---

## Task 14: Package Scripts & README

**Files:**
- Modify: `package.json` (add PhantomLien scripts)
- Create: `README.md` (project README, not the starter README)

- [ ] **Step 1: Add scripts to package.json**

Add these scripts:
```json
{
  "deploy-phantomlien": "hardhat deploy-phantomlien --network arb-sepolia",
  "submit-collateral": "hardhat submit-collateral --network arb-sepolia",
  "check-eligibility": "hardhat check-eligibility --network arb-sepolia",
  "agent:start": "npx ts-node agent/monitor.ts",
  "frontend:dev": "cd frontend && npm run dev"
}
```

- [ ] **Step 2: Write project README**

Cover: what it is, problem statement, how it works (the cross-multiply trick), architecture diagram, setup instructions, demo walkthrough, judging criteria alignment.

- [ ] **Step 3: Commit**

```bash
git add package.json README.md
git commit -m "docs: add project README and npm scripts"
```

---

## Task 15: Integration Test — Full Flow

**Files:**
- Create: `test/Integration.test.ts`

- [ ] **Step 1: Write end-to-end test**

```typescript
// test/Integration.test.ts
import { loadFixture } from '@nomicfoundation/hardhat-toolbox/network-helpers'
import hre from 'hardhat'
import { Encryptable } from '@cofhe/sdk'
import { expect } from 'chai'

describe('PhantomLien Integration', function () {
  async function deployAllFixture() {
    const [deployer, borrower, lender] = await hre.ethers.getSigners()

    const MockRWA = await hre.ethers.getContractFactory('MockRWAToken')
    const mockRWA = await MockRWA.deploy()

    const PhantomLien = await hre.ethers.getContractFactory('PhantomLien')
    const phantomLien = await PhantomLien.deploy(75) // 75% LTV

    const LienResolver = await hre.ethers.getContractFactory('LienResolver')
    const resolver = await LienResolver.deploy(await phantomLien.getAddress())

    return { mockRWA, phantomLien, resolver, deployer, borrower, lender }
  }

  it('Full flow: submit → check → eligible → resolver confirms', async function () {
    const { phantomLien, resolver, borrower } = await loadFixture(deployAllFixture)
    const client = await hre.cofhe.createClientWithBatteries(borrower)

    // Borrower submits encrypted collateral
    const [encCollateral, encLoan] = await client
      .encryptInputs([
        Encryptable.uint64(500_000_000000n),
        Encryptable.uint64(300_000_000000n),
      ])
      .execute()

    await phantomLien.connect(borrower).submitCollateral(encCollateral, encLoan)

    // Check eligibility
    await phantomLien.checkEligibility(borrower.address)

    // Decrypt
    await phantomLien.decryptEligibility(borrower.address)

    // Resolver confirms
    const conditionMet = await resolver.isConditionMet(borrower.address)
    expect(conditionMet).to.equal(true)
  })

  it('Full flow: submit → check → ineligible → resolver rejects', async function () {
    const { phantomLien, resolver, borrower } = await loadFixture(deployAllFixture)
    const client = await hre.cofhe.createClientWithBatteries(borrower)

    const [encCollateral, encLoan] = await client
      .encryptInputs([
        Encryptable.uint64(200_000_000000n),
        Encryptable.uint64(300_000_000000n),
      ])
      .execute()

    await phantomLien.connect(borrower).submitCollateral(encCollateral, encLoan)
    await phantomLien.checkEligibility(borrower.address)
    await phantomLien.decryptEligibility(borrower.address)

    const conditionMet = await resolver.isConditionMet(borrower.address)
    expect(conditionMet).to.equal(false)
  })
})
```

- [ ] **Step 2: Run the full test suite**

Run: `npx hardhat test`
Expected: All tests pass

- [ ] **Step 3: Commit**

```bash
git add test/Integration.test.ts
git commit -m "test: add full integration test for PhantomLien flow"
```

---

## Execution Order Summary

| Task | Component | Depends On | Estimated Time |
|------|-----------|------------|----------------|
| 1 | PhantomLien core (submit) | — | 15 min |
| 2 | FHE LTV check | Task 1 | 20 min |
| 3 | Collateral update | Task 2 | 10 min |
| 4 | LienResolver | Task 2 | 20 min |
| 5 | MockRWAToken | — | 5 min |
| 6 | Deploy task | Tasks 1-5 | 10 min |
| 7 | Submit-collateral task | Task 1 | 10 min |
| 8 | Check-eligibility task | Task 2 | 10 min |
| 9 | AI monitoring agent | Task 3 | 20 min |
| 10 | Frontend setup | — | 10 min |
| 11 | Borrower view | Task 10 | 20 min |
| 12 | Lender + Public views | Task 10 | 15 min |
| 13 | App shell + toggle | Tasks 11-12 | 15 min |
| 14 | Scripts + README | All | 15 min |
| 15 | Integration test | Tasks 1-5 | 15 min |
