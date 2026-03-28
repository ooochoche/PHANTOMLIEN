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
