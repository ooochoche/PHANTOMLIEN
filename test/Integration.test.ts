import { loadFixture, time } from '@nomicfoundation/hardhat-toolbox/network-helpers'
import hre from 'hardhat'
import { Encryptable } from '@cofhe/sdk'
import { expect } from 'chai'

describe('PhantomLien Integration', function () {
	async function deployAllFixture() {
		const [deployer, borrower, lender] = await hre.ethers.getSigners()

		const RWAToken = await hre.ethers.getContractFactory('ConfidentialRWAToken')
		const mockRWA = await RWAToken.deploy()

		const PhantomLien = await hre.ethers.getContractFactory('PhantomLien')
		const phantomLien = await PhantomLien.deploy(75) // 75% LTV

		const LienResolver = await hre.ethers.getContractFactory('LienResolver')
		const resolver = await LienResolver.deploy(await phantomLien.getAddress())

		return { mockRWA, phantomLien, resolver, deployer, borrower, lender }
	}

	it('Full flow: submit -> check -> eligible -> resolver confirms', async function () {
		const { phantomLien, resolver, borrower } = await loadFixture(deployAllFixture)
		const client = await hre.cofhe.createClientWithBatteries(borrower)

		// Borrower submits encrypted collateral: $500K collateral, $300K loan -> LTV 60% < 75%
		const [encCollateral, encLoan] = await client
			.encryptInputs([
				Encryptable.uint64(500_000_000000n),
				Encryptable.uint64(300_000_000000n),
			])
			.execute()

		await phantomLien.connect(borrower).submitCollateral(encCollateral, encLoan)

		// Verify position exists
		const hasPosition = await phantomLien.hasPosition(borrower.address)
		expect(hasPosition).to.equal(true)

		// Check eligibility (FHE cross-multiply: loan*100 <= collateral*maxLTV)
		await phantomLien.checkEligibility(borrower.address)

		// Verify FHE result directly
		const eligibleHandle = await phantomLien.getEligibility(borrower.address)
		await hre.cofhe.mocks.expectPlaintext(eligibleHandle, 1n) // 1n = true for ebool

		// Request decryption for resolver
		await phantomLien.decryptEligibility(borrower.address)

		// Advance time past mock async decrypt offset
		await time.increase(15)

		// Resolver confirms eligibility
		const conditionMet = await resolver.isConditionMet(borrower.address)
		expect(conditionMet).to.equal(true)
	})

	it('Full flow: submit -> check -> ineligible -> resolver rejects', async function () {
		const { phantomLien, resolver, borrower } = await loadFixture(deployAllFixture)
		const client = await hre.cofhe.createClientWithBatteries(borrower)

		// Borrower submits: $200K collateral, $300K loan -> LTV 150% > 75%
		const [encCollateral, encLoan] = await client
			.encryptInputs([
				Encryptable.uint64(200_000_000000n),
				Encryptable.uint64(300_000_000000n),
			])
			.execute()

		await phantomLien.connect(borrower).submitCollateral(encCollateral, encLoan)
		await phantomLien.checkEligibility(borrower.address)

		// Verify FHE result
		const eligibleHandle = await phantomLien.getEligibility(borrower.address)
		await hre.cofhe.mocks.expectPlaintext(eligibleHandle, 0n) // 0n = false for ebool

		// Request decryption
		await phantomLien.decryptEligibility(borrower.address)

		// Advance time past mock async decrypt offset
		await time.increase(15)

		// Resolver rejects
		const conditionMet = await resolver.isConditionMet(borrower.address)
		expect(conditionMet).to.equal(false)
	})

	it('Full flow: eligible -> update collateral -> ineligible -> resolver rejects', async function () {
		const { phantomLien, resolver, borrower } = await loadFixture(deployAllFixture)
		const client = await hre.cofhe.createClientWithBatteries(borrower)

		// Start eligible: $500K collateral, $300K loan
		const [encCollateral, encLoan] = await client
			.encryptInputs([
				Encryptable.uint64(500_000_000000n),
				Encryptable.uint64(300_000_000000n),
			])
			.execute()

		await phantomLien.connect(borrower).submitCollateral(encCollateral, encLoan)
		await phantomLien.checkEligibility(borrower.address)

		let eligibleHandle = await phantomLien.getEligibility(borrower.address)
		await hre.cofhe.mocks.expectPlaintext(eligibleHandle, 1n)

		// Decrypt and verify resolver confirms
		await phantomLien.decryptEligibility(borrower.address)
		await time.increase(15)
		let conditionMet = await resolver.isConditionMet(borrower.address)
		expect(conditionMet).to.equal(true)

		// Collateral drops to $200K -> now ineligible
		const [newCollateral] = await client
			.encryptInputs([Encryptable.uint64(200_000_000000n)])
			.execute()

		await phantomLien.connect(borrower).updateCollateral(newCollateral)

		// Recheck eligibility
		await phantomLien.checkEligibility(borrower.address)

		eligibleHandle = await phantomLien.getEligibility(borrower.address)
		await hre.cofhe.mocks.expectPlaintext(eligibleHandle, 0n)

		// Decrypt and verify resolver now rejects
		await phantomLien.decryptEligibility(borrower.address)
		await time.increase(15)
		conditionMet = await resolver.isConditionMet(borrower.address)
		expect(conditionMet).to.equal(false)
	})
})
