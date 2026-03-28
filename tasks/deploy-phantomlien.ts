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

		// Deploy ConfidentialRWAToken (FHERC20)
		const RWAToken = await ethers.getContractFactory('ConfidentialRWAToken')
		const rwaToken = await RWAToken.deploy()
		await rwaToken.waitForDeployment()
		const rwaAddress = await rwaToken.getAddress()
		console.log(`ConfidentialRWAToken deployed to: ${rwaAddress}`)
		saveDeployment(network.name, 'ConfidentialRWAToken', rwaAddress)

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
		console.log(`  ConfidentialRWAToken: ${rwaAddress}`)
		console.log(`  PhantomLien:   ${lienAddress}`)
		console.log(`  LienResolver:  ${resolverAddress}`)
	})
