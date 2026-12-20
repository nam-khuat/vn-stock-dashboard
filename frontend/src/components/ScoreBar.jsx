import React from 'react'
import { scoreBandClass } from '../format.js'

export default function ScoreBar({ score, scoreMax = 10, showDen = true, size = 'md' }) {
  const max = scoreMax || 10
  const pct = score == null ? 0 : Math.min(100, (score / max) * 100)
  return (
    <span
      className={`score-cell score-${size} ${scoreBandClass(score)}`}
      title={score == null ? 'Chưa có điểm' : `Score ${score}/${max}`}
    >
      <span className="score-bar-track">
        <span className="score-bar-fill" style={{ width: `${pct}%` }} />
      </span>
      <span className="score-cell-num">
        {score ?? '—'}
        {showDen && score != null && <span className="score-cell-den">/{max}</span>}
      </span>
    </span>
  )
}
