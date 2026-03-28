import { loadFixture, time } from '@nomicfoundation/hardhat-toolbox/network-helpers'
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

		// Request decryption
		await phantomLien.decryptEligibility(borrower.address)

		// Advance time to satisfy mock async offset (up to 11 seconds)
		await time.increase(15)

		// Resolver should confirm eligibility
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

		// Request decryption
		await phantomLien.decryptEligibility(borrower.address)

		// Advance time to satisfy mock async offset
		await time.increase(15)

		const result = await resolver.isConditionMet(borrower.address)
		expect(result).to.equal(false)
	})
})
