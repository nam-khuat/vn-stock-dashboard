import React, { useMemo } from 'react'
import { formatNumber, parseRatio } from '../format.js'

export default function SummaryBar({ stocks, onPickBand, activeBand }) {
  const s = useMemo(() => {
    const valid = stocks.filter((x) => !x.error && x.change_pct != null)
    const up = valid.filter((x) => x.change_pct > 0).length
    const down = valid.filter((x) => x.change_pct < 0).length
    const flat = valid.length - up - down
    const scored = stocks.filter((x) => x.score != null)
    const avg = scored.length ? scored.reduce((a, x) => a + x.score, 0) / scored.length : null
    const strong = scored.filter((x) => x.score >= 8).length
    const aboveMa = valid.filter((x) => x.above_ma20).length
    const volSpike = valid.filter((x) => (parseRatio(x.vol_vs_avg10) ?? 0) >= 1.5).length
    return { total: valid.length, up, down, flat, avg, strong, aboveMa, volSpike, errors: stocks.length - valid.length }
  }, [stocks])

  if (!stocks.length) return null
  const pct = (n) => (s.total ? (n / s.total) * 100 : 0)

  return (
    <section className="summary" aria-label="Tổng quan rổ">
      <div className="summary-card breadth">
        <div className="summary-label">Độ rộng</div>
        <div className="breadth-nums">
          <span className="pos">▲ {s.up}</span>
          <span className="flat">■ {s.flat}</span>
          <span className="neg">▼ {s.down}</span>
        </div>
        <div className="breadth-bar" role="img" aria-label={`${s.up} tăng, ${s.flat} đứng, ${s.down} giảm`}>
          <span className="bg-pos" style={{ width: `${pct(s.up)}%` }} />
          <span className="bg-flat" style={{ width: `${pct(s.flat)}%` }} />
          <span className="bg-neg" style={{ width: `${pct(s.down)}%` }} />
        </div>
      </div>

      <div className="summary-card">
        <div className="summary-label">Điểm trung bình</div>
        <div className="summary-value">
          {s.avg == null ? '—' : formatNumber(s.avg, 1)}
          <span className="summary-unit">/10</span>
        </div>
      </div>

      <button
        className={`summary-card clickable${activeBand === 'high' ? ' active' : ''}`}
        onClick={() => onPickBand(activeBand === 'high' ? 'all' : 'high')}
        title="Lọc các mã score ≥ 8"
      >
        <div className="summary-label">Score mạnh (≥8)</div>
        <div className="summary-value accent">
          {s.strong}
          <span className="summary-unit"> mã</span>
        </div>
      </button>

      <div className="summary-card">
        <div className="summary-label">Trên MA20</div>
        <div className="summary-value">
          {s.aboveMa}
          <span className="summary-unit">/{s.total}</span>
        </div>
      </div>

      <div className="summary-card">
        <div className="summary-label">KL đột biến (≥1.5x)</div>
        <div className="summary-value">
          {s.volSpike}
          <span className="summary-unit"> mã</span>
        </div>
      </div>
    </section>
  )
}
