import React from 'react'

export function scoreBandClass(v) {
  if (v === null || v === undefined || Number.isNaN(v)) return 'score-band-none'
  if (v >= 8) return 'score-band-high'
  if (v >= 5) return 'score-band-mid'
  return 'score-band-low'
}

export default function ScoreBar({ score, scoreMax = 10, showNum = true, showDen = true }) {
  const pct = score == null ? 0 : Math.min(100, (score / (scoreMax || 10)) * 100)
  return (
    <span className={`score-cell ${scoreBandClass(score)}`}>
      <span className="score-bar-track">
        <span className="score-bar-fill" style={{ width: `${pct}%` }} />
      </span>
      {showNum && (
        <span className="score-cell-num">
          {score ?? '—'}
          {showDen && score != null && <span className="score-cell-den">/{scoreMax || 10}</span>}
        </span>
      )}
    </span>
  )
}