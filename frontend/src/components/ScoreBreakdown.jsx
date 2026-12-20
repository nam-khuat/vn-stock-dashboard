import React from 'react'

// Giữ đồng bộ với backend/app/scoring.py
const CRITERIA = [
  { key: 'price', text: 'Tăng giá', max: 3, rule: '≥ 2.5%: 3đ · > 0%: 2đ' },
  { key: 'liquidity', text: 'Thanh khoản', max: 3, rule: 'Chỉ khi phiên tăng: KL ≥ 1.5x tb10 phiên trước: 3đ · ≥ 1.2x: 2đ' },
  { key: 'trend', text: 'Xu hướng', max: 2, rule: 'Giá đóng cửa > MA20 (cần đủ 20 phiên): 2đ' },
  { key: 'momentum', text: 'Động lượng', max: 2, rule: 'RSI14 (Wilder) trong 48–72: 2đ' },
]

export default function ScoreBreakdown({ breakdown, bandClass }) {
  if (!breakdown) return <div className="muted">Chưa có dữ liệu.</div>
  return (
    <div className={`breakdown ${bandClass || ''}`}>
      {CRITERIA.map((c) => {
        const val = breakdown[c.key] ?? 0
        const full = val >= c.max
        return (
          <div key={c.key} className={`breakdown-row${val > 0 ? ' hit' : ''}`}>
            <div className="breakdown-head">
              <span className="breakdown-label">
                <span className="breakdown-check" aria-hidden="true">{val > 0 ? (full ? '●' : '◐') : '○'}</span>
                {c.text}
              </span>
              <span className="breakdown-value">
                {val}<span className="muted">/{c.max}</span>
              </span>
            </div>
            <span className="breakdown-track">
              <span className="breakdown-fill" style={{ width: `${(val / c.max) * 100}%` }} />
            </span>
            <span className="breakdown-rule">{c.rule}</span>
          </div>
        )
      })}
    </div>
  )
}
