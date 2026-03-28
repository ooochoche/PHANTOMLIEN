// Polyfill localStorage for Node.js v25+
// Must run before hardhat.config.ts loads @cofhe/sdk which initializes zustand
// with localStorage persist middleware.
const store = {};
Object.defineProperty(globalThis, 'localStorage', {
  value: {
    getItem(key) { return store[key] ?? null; },
    setItem(key, value) { store[key] = String(value); },
    removeItem(key) { delete store[key]; },
    clear() { for (const k in store) delete store[k]; },
    get length() { return Object.keys(store).length; },
    key(i) { return Object.keys(store)[i] ?? null; },
  },
  writable: true,
  configurable: true,
  enumerable: true,
});
