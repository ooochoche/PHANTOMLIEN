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
