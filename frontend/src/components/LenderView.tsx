import { useState, useEffect, useCallback } from 'react'
import { ethers } from 'ethers'
import { CONTRACTS, PHANTOMLIEN_ABI } from '../config'

interface LenderViewProps {
  signer: ethers.Signer | null
  borrowerAddress: string
}

export function LenderView({ signer, borrowerAddress }: LenderViewProps) {
  const [eligible, setEligible] = useState<boolean | null>(null)
  const [checked, setChecked] = useState(false)
  const [hasPosition, setHasPosition] = useState(false)
  const [maxLTV, setMaxLTV] = useState<number>(0)
  const [loading, setLoading] = useState(false)
  const [lookupAddr, setLookupAddr] = useState(borrowerAddress)

  const fetchStatus = useCallback(async (addr: string) => {
    if (!signer || !addr) return
    setLoading(true)
    try {
      const contract = new ethers.Contract(CONTRACTS.phantomLien, PHANTOMLIEN_ABI, signer)
      const ltv = await contract.maxLTV()
      setMaxLTV(Number(ltv))

      const pos = await contract.hasPosition(addr)
      setHasPosition(pos)

      if (pos) {
        const isChk = await contract.isChecked(addr)
        setChecked(isChk)
        if (isChk) {
          const [result, ready] = await contract.getDecryptedEligibility(addr)
          if (ready) setEligible(result)
          else setEligible(null)
        }
      }
    } catch { /* contract not deployed */ }
    setLoading(false)
  }, [signer])

  useEffect(() => {
    if (borrowerAddress) {
      setLookupAddr(borrowerAddress)
      fetchStatus(borrowerAddress)
    }
  }, [borrowerAddress, fetchStatus])

  const truncate = (a: string) => a ? `${a.slice(0, 6)}...${a.slice(-4)}` : '\u2014'

  const eligibilityText = () => {
    if (!hasPosition) return 'No position'
    if (!checked) return 'Not checked'
    if (eligible === null) return 'Decrypting...'
    return eligible ? 'ELIGIBLE' : 'NOT ELIGIBLE'
  }

  const eligibilityClass = () => {
    if (!hasPosition || !checked || eligible === null) return 'pending'
    return eligible ? 'yes' : 'no'
  }

  return (
    <div className="view lender-view">
      <div className="section-header">
        <h3>Borrower Lookup</h3>
        <p>Check eligibility without seeing financial details</p>
      </div>

      <div className="lookup-bar">
        <input
          type="text"
          value={lookupAddr}
          onChange={(e) => setLookupAddr(e.target.value)}
          placeholder="0x... borrower address"
          spellCheck={false}
        />
        <button
          className="lookup-btn"
          onClick={() => fetchStatus(lookupAddr)}
          disabled={loading || !lookupAddr}
        >
          {loading ? '...' : 'Lookup'}
        </button>
      </div>

      <div className="data-table">
        <div className="data-row">
          <span className="label">Borrower</span>
          <span className="value mono">{truncate(lookupAddr)}</span>
        </div>
        <div className="data-row">
          <span className="label">Collateral</span>
          <span className="encrypted-tag">
            <svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
              <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
              <path d="M7 11V7a5 5 0 0 1 10 0v4" />
            </svg>
            FHE ENCRYPTED
          </span>
        </div>
        <div className="data-row">
          <span className="label">Loan Amount</span>
          <span className="encrypted-tag">
            <svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
              <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
              <path d="M7 11V7a5 5 0 0 1 10 0v4" />
            </svg>
            FHE ENCRYPTED
          </span>
        </div>
        <div className="data-row">
          <span className="label">LTV Threshold</span>
          <span className="value">{maxLTV > 0 ? `${maxLTV}%` : '\u2014'}</span>
        </div>
        <div className="data-row">
          <span className="label">Eligibility</span>
          <span className={`eligible-tag ${eligibilityClass()}`}>
            {eligibilityText()}
          </span>
        </div>
      </div>

      <div className="info-grid">
        <div className="info-card">
          <h4>Visible to lender</h4>
          <ul>
            <li>Whether borrower has an active position</li>
            <li>Pass/fail eligibility result (boolean)</li>
            <li>The configured maximum LTV ratio</li>
          </ul>
        </div>
        <div className="info-card">
          <h4 className="redacted">Hidden from lender</h4>
          <ul>
            <li>Actual collateral value (FHE encrypted)</li>
            <li>Actual loan amount (FHE encrypted)</li>
            <li>Computed LTV ratio (never materialized)</li>
          </ul>
        </div>
      </div>
    </div>
  )
}
