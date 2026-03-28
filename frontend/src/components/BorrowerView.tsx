import { useState } from 'react'
import { ethers } from 'ethers'
import { CONTRACTS, PHANTOMLIEN_ABI } from '../config'

interface BorrowerViewProps {
  signer: ethers.Signer | null
}

type Step = 'idle' | 'checking-position' | 'running-ltv' | 'requesting-decrypt' | 'polling' | 'done' | 'error'

export function BorrowerView({ signer }: BorrowerViewProps) {
  const [collateral, setCollateral] = useState('')
  const [loan, setLoan] = useState('')
  const [status, setStatus] = useState('')
  const [eligible, setEligible] = useState<boolean | null>(null)
  const [loading, setLoading] = useState(false)
  const [step, setStep] = useState<Step>('idle')

  const ltvPct = collateral && loan && Number(collateral) > 0
    ? (Number(loan) / Number(collateral)) * 100
    : null

  const submitAndCheck = async () => {
    if (!signer || !collateral || !loan) return
    setLoading(true)
    setEligible(null)
    setStep('checking-position')

    try {
      const contract = new ethers.Contract(CONTRACTS.phantomLien, PHANTOMLIEN_ABI, signer)
      const address = await signer.getAddress()

      setStatus('Checking on-chain position...')
      const hasPosition = await contract.hasPosition(address)

      if (!hasPosition) {
        setStatus(
          'No collateral found on-chain.\n' +
          `Submit via CLI: npx hardhat submit-collateral --collateral ${collateral} --loan ${loan} --network arb-sepolia`
        )
        setStep('error')
        setLoading(false)
        return
      }

      setStep('running-ltv')
      setStatus('Running encrypted LTV check (3 FHE ops: 2x mul, 1x lte)...')
      const checkTx = await contract.checkEligibility(address)
      await checkTx.wait()

      setStep('requesting-decrypt')
      setStatus('Requesting decryption from CoFHE oracle...')
      const decryptTx = await contract.decryptEligibility(address)
      await decryptTx.wait()

      setStep('polling')
      setStatus('Awaiting decryption result...')
      for (let i = 0; i < 30; i++) {
        const [result, ready] = await contract.getDecryptedEligibility(address)
        if (ready) {
          setEligible(result)
          setStep('done')
          setStatus(result
            ? 'ELIGIBLE — Loan proceeds via ReinieraOS escrow'
            : 'NOT ELIGIBLE — Collateral below threshold')
          setLoading(false)
          return
        }
        await new Promise((r) => setTimeout(r, 2000))
      }
      setStatus('Decryption timed out. Try again.')
      setStep('error')
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err)
      setStatus(`Error: ${message}`)
      setStep('error')
    }
    setLoading(false)
  }

  const stepDefs = [
    { key: 'checking-position' as Step, label: 'Position' },
    { key: 'running-ltv' as Step, label: 'FHE Check' },
    { key: 'requesting-decrypt' as Step, label: 'Decrypt' },
    { key: 'polling' as Step, label: 'Result' },
  ]

  const stepOrder: Step[] = ['checking-position', 'running-ltv', 'requesting-decrypt', 'polling', 'done']
  const currentIdx = stepOrder.indexOf(step)

  return (
    <div className="view borrower-view">
      <div className="section-header">
        <h3>Submit Encrypted Collateral</h3>
        <p>Values are FHE-encrypted client-side before reaching the contract</p>
      </div>

      <div className="borrower-grid">
        {/* Input Card */}
        <div className="card">
          <div className="card-title">
            <span className="icon">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
                <path d="M7 11V7a5 5 0 0 1 10 0v4" />
              </svg>
            </span>
            Encrypted Inputs
          </div>

          <div className="field">
            <div className="field-label">
              <span>Collateral Value</span>
              <span className="hint">USD equivalent</span>
            </div>
            <div className="input-group">
              <span className="input-prefix">$</span>
              <input
                type="number"
                value={collateral}
                onChange={(e) => setCollateral(e.target.value)}
                placeholder="500000"
                disabled={loading}
              />
            </div>
          </div>

          <div className="field">
            <div className="field-label">
              <span>Loan Request</span>
              <span className="hint">Amount to borrow</span>
            </div>
            <div className="input-group">
              <span className="input-prefix">$</span>
              <input
                type="number"
                value={loan}
                onChange={(e) => setLoan(e.target.value)}
                placeholder="300000"
                disabled={loading}
              />
            </div>
          </div>

          {ltvPct !== null && (
            <div className="ltv-bar">
              <div className="ltv-header">
                <span className="label">LTV Ratio</span>
                <span className={`value ${ltvPct <= 75 ? 'safe' : 'danger'}`}>
                  {ltvPct.toFixed(1)}%
                </span>
              </div>
              <div className="ltv-track">
                <div
                  className={`ltv-fill ${ltvPct <= 75 ? 'safe' : 'danger'}`}
                  style={{ width: `${Math.min(ltvPct, 100)}%` }}
                />
                <div className="ltv-marker" style={{ left: '75%' }}>
                  <span className="ltv-marker-label">75%</span>
                </div>
              </div>
            </div>
          )}

          <button
            className="action-btn"
            onClick={submitAndCheck}
            disabled={loading || !signer || !collateral || !loan}
          >
            {loading ? (
              <span className="btn-spinner">
                <span className="spinner" />
                Processing...
              </span>
            ) : (
              'Check Eligibility'
            )}
          </button>
        </div>

        {/* Status Card */}
        <div className="card">
          <div className="card-title">
            <span className="icon">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <polyline points="22 12 18 12 15 21 9 3 6 12 2 12" />
              </svg>
            </span>
            Eligibility Result
          </div>

          {step !== 'idle' && step !== 'error' && (
            <div className="steps">
              {stepDefs.map((s) => {
                const thisIdx = stepOrder.indexOf(s.key)
                const isDone = currentIdx > thisIdx
                const isActive = step === s.key
                return (
                  <div key={s.key} className={`step ${isDone ? 'done' : ''} ${isActive ? 'active' : ''}`}>
                    <div className="step-dot-wrap">
                      <div className="step-line" />
                      <div className="step-circle">
                        {isDone && (
                          <svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                            <polyline points="20 6 9 17 4 12" />
                          </svg>
                        )}
                      </div>
                      <div className="step-line" />
                    </div>
                    <span className="step-name">{s.label}</span>
                  </div>
                )
              })}
            </div>
          )}

          {status && (
            <div className={`status-box ${step === 'error' ? 'error' : step === 'done' ? 'success' : ''}`}>
              {status}
            </div>
          )}

          {eligible !== null && (
            <div className={`result ${eligible ? 'eligible' : 'ineligible'}`}>
              <div className="result-icon">
                {eligible ? (
                  <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" />
                    <polyline points="22 4 12 14.01 9 11.01" />
                  </svg>
                ) : (
                  <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                    <circle cx="12" cy="12" r="10" />
                    <line x1="15" y1="9" x2="9" y2="15" />
                    <line x1="9" y1="9" x2="15" y2="15" />
                  </svg>
                )}
              </div>
              <div className="result-label">{eligible ? 'ELIGIBLE' : 'NOT ELIGIBLE'}</div>
            </div>
          )}

          {step === 'idle' && eligible === null && (
            <div className="status-box">
              Enter collateral and loan values, then click "Check Eligibility" to run the encrypted LTV computation.
            </div>
          )}

          <div className="note">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
              <path d="M7 11V7a5 5 0 0 1 10 0v4" />
            </svg>
            <span>
              Collateral and loan values are FHE-encrypted before reaching the contract.
              The lender never sees these numbers — only the boolean result.
            </span>
          </div>
        </div>
      </div>
    </div>
  )
}
