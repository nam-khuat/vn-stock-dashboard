import React from 'react'

const LABELS = {
  price: { text: 'Tăng giá', max: 3 },
  liquidity: { text: 'Thanh khoản', max: 3 },
  trend: { text: 'Xu hướng MA20', max: 2 },
  momentum: { text: 'Momentum RSI', max: 2 },
}

export default function ScoreBreakdown({ breakdown, bandClass }) {
  if (!breakdown) return null
  return (
    <div className={`breakdown ${bandClass || ''}`}>
      {Object.entries(LABELS).map(([key, cfg]) => {
        const val = breakdown[key] ?? 0
        const max = cfg.max
        const pct = (val / max) * 100
        return (
          <div key={key} className="breakdown-row">
            <span className="breakdown-label">{cfg.text}</span>
            <span className="breakdown-track">
              <span className="breakdown-fill" style={{ width: `${pct}%` }} />
            </span>
            <span className="breakdown-value">
              {val}/{max}
            </span>
          </div>
        )
      })}
    </div>
  )
}