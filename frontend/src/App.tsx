import { useState, useCallback } from 'react'
import { ethers } from 'ethers'
import { BorrowerView } from './components/BorrowerView'
import { LenderView } from './components/LenderView'
import { PublicView } from './components/PublicView'
import './App.css'

type View = 'borrower' | 'lender' | 'public'

function App() {
  const [activeView, setActiveView] = useState<View>('borrower')
  const [borrowerAddress, setBorrowerAddress] = useState('')
  const [signer, setSigner] = useState<ethers.Signer | null>(null)
  const [account, setAccount] = useState('')

  const connectWallet = useCallback(async () => {
    if (typeof window.ethereum === 'undefined') {
      alert('MetaMask or another Web3 wallet is required.')
      return
    }
    try {
      const provider = new ethers.BrowserProvider(window.ethereum)
      await provider.send('eth_requestAccounts', [])
      const s = await provider.getSigner()
      const addr = await s.getAddress()
      setSigner(s)
      setAccount(addr)
      setBorrowerAddress(addr)
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err)
      alert(`Connection failed: ${message}`)
    }
  }, [])

  return (
    <div className="app">
      {/* Navbar */}
      <nav className="navbar">
        <div className="nav-inner">
          <div className="nav-left">
            <div className="logo">
              <div className="logo-icon">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
                </svg>
              </div>
              <span className="logo-text">PhantomLien</span>
            </div>

            <div className="nav-tabs">
              <button
                className={`nav-tab${activeView === 'borrower' ? ' active' : ''}`}
                onClick={() => setActiveView('borrower')}
              >
                Borrower
              </button>
              <button
                className={`nav-tab${activeView === 'lender' ? ' active' : ''}`}
                onClick={() => setActiveView('lender')}
              >
                Lender
              </button>
              <button
                className={`nav-tab${activeView === 'public' ? ' active' : ''}`}
                onClick={() => setActiveView('public')}
              >
                Explorer
              </button>
            </div>
          </div>

          <div className="nav-right">
            <div className="chain-badge">
              <span className="chain-dot" />
              Fhenix CoFHE
            </div>
            <div className="chain-badge secondary">FHERC20</div>
            {account ? (
              <div className="wallet-badge">
                <span className="wallet-dot" />
                {account.slice(0, 6)}...{account.slice(-4)}
              </div>
            ) : (
              <button className="connect-btn" onClick={connectWallet}>
                Connect Wallet
              </button>
            )}
          </div>
        </div>
      </nav>

      {/* Hero */}
      <section className="hero">
        <div className="hero-inner">
          <div className="hero-content">
            <h1>
              {activeView === 'borrower' && 'Prove you qualify without revealing what you own.'}
              {activeView === 'lender' && 'Verify eligibility without seeing financials.'}
              {activeView === 'public' && 'On-chain data is fully encrypted.'}
            </h1>
            <p className="hero-sub">
              {activeView === 'borrower' && 'Submit encrypted collateral and loan values. The smart contract computes your LTV eligibility using FHE — no financial data is ever revealed on-chain.'}
              {activeView === 'lender' && 'Look up any borrower position. You see only one thing: eligible or not. Collateral values, loan amounts, and LTV ratios remain permanently encrypted.'}
              {activeView === 'public' && 'Every value stored on-chain is an opaque FHE ciphertext handle. The contract computes on encrypted data it cannot read.'}
            </p>
            <div className="hero-badges">
              <span className="hero-badge">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>
                FHE Encrypted
              </span>
              <span className="hero-badge">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/></svg>
                3 FHE Ops
              </span>
              <span className="hero-badge">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>
                Zero Leakage
              </span>
            </div>
          </div>
          <div className="hero-card">
            <div className="hero-card-label">Privacy Level</div>
            <div className="hero-card-value">
              {activeView === 'borrower' && 'Full Access'}
              {activeView === 'lender' && 'Boolean Only'}
              {activeView === 'public' && 'Ciphertext'}
            </div>
            <div className="hero-card-bar-wrap">
              <div className="hero-card-bar">
                <div
                  className={`hero-card-fill ${activeView}`}
                  style={{
                    width: activeView === 'borrower' ? '100%' : activeView === 'lender' ? '35%' : '8%'
                  }}
                />
              </div>
              <span className="hero-card-pct">
                {activeView === 'borrower' ? '100%' : activeView === 'lender' ? '35%' : '8%'} visible
              </span>
            </div>
            <div className="hero-card-icon">
              <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1" strokeLinecap="round" strokeLinejoin="round" opacity="0.15">
                <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
              </svg>
            </div>
          </div>
        </div>
      </section>

      {/* Stats */}
      <section className="stats">
        <div className="stats-inner">
          <div className="stat-card">
            <div className="stat-top">
              <span className="stat-label">Protocol</span>
              <span className="stat-icon green">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>
              </span>
            </div>
            <span className="stat-value">PhantomLien</span>
          </div>
          <div className="stat-card">
            <div className="stat-top">
              <span className="stat-label">Max LTV</span>
              <span className="stat-icon teal">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/></svg>
              </span>
            </div>
            <span className="stat-value">75%</span>
          </div>
          <div className="stat-card">
            <div className="stat-top">
              <span className="stat-label">FHE Operations</span>
              <span className="stat-icon blue">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="2" y="7" width="20" height="14" rx="2" ry="2"/><path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"/></svg>
              </span>
            </div>
            <span className="stat-value">2 mul + 1 lte</span>
          </div>
          <div className="stat-card">
            <div className="stat-top">
              <span className="stat-label">Collateral Token</span>
              <span className="stat-icon green">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="12" r="10"/><path d="M12 6v12M6 12h12"/></svg>
              </span>
            </div>
            <span className="stat-value">tPROPERTY</span>
          </div>
        </div>
      </section>

      {/* Main content */}
      <main className="main">
        <div className="main-inner">
          {activeView === 'borrower' && <BorrowerView signer={signer} />}
          {activeView === 'lender' && <LenderView signer={signer} borrowerAddress={borrowerAddress} />}
          {activeView === 'public' && <PublicView />}
        </div>
      </main>

      {/* Footer */}
      <footer className="footer">
        <div className="footer-inner">
          <span>PhantomLien — Confidential RWA Lending</span>
          <span>Built on Fhenix CoFHE</span>
        </div>
      </footer>

      {/* Mobile bottom nav */}
      <nav className="mobile-nav">
        {(['borrower', 'lender', 'public'] as View[]).map(v => (
          <button
            key={v}
            className={`mobile-tab${activeView === v ? ' active' : ''}`}
            onClick={() => setActiveView(v)}
          >
            {v === 'borrower' ? 'Borrower' : v === 'lender' ? 'Lender' : 'Explorer'}
          </button>
        ))}
      </nav>
    </div>
  )
}

export default App
