import { loadFixture } from '@nomicfoundation/hardhat-toolbox/network-helpers'
import hre from 'hardhat'
import { Encryptable, FheTypes } from '@cofhe/sdk'

describe('Counter', function () {
	async function deployCounterFixture() {
		const [signer, signer2, bob, alice] = await hre.ethers.getSigners()

		const Counter = await hre.ethers.getContractFactory('Counter')
		const counter = await Counter.connect(bob).deploy()

		return { counter, signer, bob, alice }
	}

	describe('Functionality', function () {
		it('Should increment the counter', async function () {
			const { counter, bob } = await loadFixture(deployCounterFixture)
			const count = await counter.count()
			await hre.cofhe.mocks.expectPlaintext(count, 0n)

			await counter.connect(bob).increment()

			const count2 = await counter.count()
			await hre.cofhe.mocks.expectPlaintext(count2, 1n)
		})

		it('Should decrement the counter after increment', async function () {
			const { counter, bob } = await loadFixture(deployCounterFixture)

			await counter.connect(bob).increment()
			const count1 = await counter.count()
			await hre.cofhe.mocks.expectPlaintext(count1, 1n)

			await counter.connect(bob).decrement()
			const count2 = await counter.count()
			await hre.cofhe.mocks.expectPlaintext(count2, 0n)
		})

		it('Should encrypt and reset the counter', async function () {
			const { counter, bob } = await loadFixture(deployCounterFixture)

			// Create a client with batteries (includes permit)
			const client = await hre.cofhe.createClientWithBatteries(bob)

			// Encrypt an input value
			const [encryptedInput] = await client
				.encryptInputs([Encryptable.uint32(5n)])
				.execute()

			// Reset counter with encrypted value
			await counter.connect(bob).reset(encryptedInput)

			const count = await counter.count()
			await hre.cofhe.mocks.expectPlaintext(count, 5n)
		})
	})
})
