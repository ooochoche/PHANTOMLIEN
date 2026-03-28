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
