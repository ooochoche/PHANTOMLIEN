import { useState, useEffect, useCallback } from 'react'

export function PublicView() {
  const [glitch, setGlitch] = useState(false)

  useEffect(() => {
    const trigger = () => {
      const delay = 2800 + Math.random() * 1400
      setTimeout(() => {
        setGlitch(true)
        setTimeout(() => setGlitch(false), 100 + Math.random() * 60)
        trigger()
      }, delay)
    }
    trigger()
  }, [])

  const handles = [
    {
      name: 'positions[borrower].collateralValue',
      type: 'euint64',
      hash: '0x7f3a8b2c1d4e5f6a7b8c9d0e1f2a3b4c5d6e7f8a9b0c1d2e3f4a5b6c7d8e9f',
    },
    {
      name: 'positions[borrower].loanAmount',
      type: 'euint64',
      hash: '0x9b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6e7f8a9b0c1d2e3f4a5b6c7d8e9f0a1b',
    },
    {
      name: 'positions[borrower].eligible',
      type: 'ebool',
      hash: '0x4e1f2a3b4c5d6e7f8a9b0c1d2e3f4a5b6c7d8e9f0a1b2c3d4e5f6a7b8c9d0e',
    },
  ]

  const scramble = useCallback((hex: string) => {
    if (!glitch) return hex
    const chars = '0123456789abcdef'
    return '0x' + Array.from(hex.slice(2)).map(() => chars[Math.floor(Math.random() * 16)]).join('')
  }, [glitch])

  return (
    <div className="view public-view">
      <div className="section-header">
        <h3>Contract Storage</h3>
        <p>All values are opaque FHE ciphertext handles — no plaintext exists on-chain</p>
      </div>

      <div className="terminal">
        <div className="terminal-bar">
          <span className="terminal-dot r" />
          <span className="terminal-dot y" />
          <span className="terminal-dot g" />
          <span className="terminal-title">PhantomLien.sol</span>
        </div>

        <div className="terminal-body">
          {handles.map((h) => (
            <div key={h.name} className="slot">
              <div className="slot-meta">
                <span className="slot-name">{h.name}</span>
                <span className="type-badge">{h.type}</span>
              </div>
              <code className={`slot-hash ${glitch ? 'glitch' : ''}`}>
                {scramble(h.hash)}
              </code>
            </div>
          ))}
        </div>

        <div className="terminal-footer">
          <div className="tf-row">
            <span className="k">FHE Operations</span>
            <span className="v"><code>mul</code> x2 + <code>lte</code> x1</span>
          </div>
          <div className="tf-row">
            <span className="k">Computation</span>
            <span className="v"><code>loan * 100 &lt;= collateral * maxLTV</code></span>
          </div>
          <div className="tf-row">
            <span className="k">Plaintext Leaked</span>
            <span className="v" style={{ color: 'var(--primary-light)' }}>None</span>
          </div>
        </div>
      </div>

      <div className="explainer">
        <p>
          All on-chain values are <strong>FHE ciphertext handles</strong> — opaque 256-bit
          references pointing to encrypted data inside the Fhenix CoFHE coprocessor.
        </p>
        <p>
          The contract computes <code>loan * 100 &lt;= collateral * maxLTV</code> entirely
          on encrypted values. Intermediate products never exist as plaintext. Only the final
          boolean is decryptable, and only by authorized parties.
        </p>
      </div>
    </div>
  )
}
