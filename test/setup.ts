// Polyfill localStorage for Node.js v25+
// Node v25 exposes localStorage as a global property but setItem/getItem
// don't work without --localstorage-file flag. The @cofhe/sdk uses zustand
// which requires a working localStorage for persist middleware.
//
// This must be loaded BEFORE any other module via --require or .mocharc.yml.

const store: Record<string, string> = {}
const localStoragePolyfill = {
	getItem(key: string): string | null { return store[key] ?? null },
	setItem(key: string, value: string): void { store[key] = value },
	removeItem(key: string): void { delete store[key] },
	clear(): void { for (const k in store) delete store[k] },
	get length(): number { return Object.keys(store).length },
	key(i: number): string | null { return Object.keys(store)[i] ?? null },
}

Object.defineProperty(globalThis, 'localStorage', {
	value: localStoragePolyfill,
	writable: true,
	configurable: true,
	enumerable: true,
})
