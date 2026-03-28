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

	describe('LTV Check', function () {
		it('Should mark borrower eligible when LTV is within threshold', async function () {
			const { phantomLien, borrower } = await loadFixture(deployFixture)
			const client = await hre.cofhe.createClientWithBatteries(borrower)

			// $500K collateral, $300K loan -> LTV = 60% < 75% -> eligible
			const [encCollateral, encLoan] = await client
				.encryptInputs([
					Encryptable.uint64(500_000_000000n),
					Encryptable.uint64(300_000_000000n),
				])
				.execute()

			await phantomLien.connect(borrower).submitCollateral(encCollateral, encLoan)
			await phantomLien.connect(borrower).checkEligibility(borrower.address)

			const eligibleHandle = await phantomLien.getEligibility(borrower.address)
			await hre.cofhe.mocks.expectPlaintext(eligibleHandle, 1n) // 1n = true
		})

		it('Should mark borrower ineligible when LTV exceeds threshold', async function () {
			const { phantomLien, borrower } = await loadFixture(deployFixture)
			const client = await hre.cofhe.createClientWithBatteries(borrower)

			// $200K collateral, $300K loan -> LTV = 150% > 75% -> ineligible
			const [encCollateral, encLoan] = await client
				.encryptInputs([
					Encryptable.uint64(200_000_000000n),
					Encryptable.uint64(300_000_000000n),
				])
				.execute()

			await phantomLien.connect(borrower).submitCollateral(encCollateral, encLoan)
			await phantomLien.connect(borrower).checkEligibility(borrower.address)

			const eligibleHandle = await phantomLien.getEligibility(borrower.address)
			await hre.cofhe.mocks.expectPlaintext(eligibleHandle, 0n) // 0n = false
		})
	})

	describe('Collateral Update', function () {
		it('Should allow borrower to update collateral and recheck', async function () {
			const { phantomLien, borrower } = await loadFixture(deployFixture)
			const client = await hre.cofhe.createClientWithBatteries(borrower)

			// Initial: $500K collateral, $300K loan -> eligible
			const [encCollateral, encLoan] = await client
				.encryptInputs([
					Encryptable.uint64(500_000_000000n),
					Encryptable.uint64(300_000_000000n),
				])
				.execute()

			await phantomLien.connect(borrower).submitCollateral(encCollateral, encLoan)
			await phantomLien.connect(borrower).checkEligibility(borrower.address)

			let eligibleHandle = await phantomLien.getEligibility(borrower.address)
			await hre.cofhe.mocks.expectPlaintext(eligibleHandle, 1n)

			// Update: collateral drops to $200K -> ineligible
			const [newCollateral] = await client
				.encryptInputs([Encryptable.uint64(200_000_000000n)])
				.execute()

			await phantomLien.connect(borrower).updateCollateral(newCollateral)
			await phantomLien.connect(borrower).checkEligibility(borrower.address)

			eligibleHandle = await phantomLien.getEligibility(borrower.address)
			await hre.cofhe.mocks.expectPlaintext(eligibleHandle, 0n)
		})
	})
})
