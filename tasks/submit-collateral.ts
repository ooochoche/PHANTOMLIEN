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
