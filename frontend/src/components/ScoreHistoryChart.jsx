import React from 'react'
import { formatPct, formatPrice, scoreBand, shortDate } from '../format.js'

const W = 360
const H = 130
const PAD = { l: 22, r: 8, t: 10, b: 20 }

/** Cột = score theo ngày (thang 0–10, trục trái), đường = giá đóng cửa (tỉ lệ tự do). */
export default function ScoreHistoryChart({ points, loading, error }) {
  if (loading) return <div className="skeleton chart-skeleton" />
  if (error) return <div className="muted">Không tải được lịch sử: {error}</div>
  if (!points || points.length === 0) return <div className="muted">Chưa có lịch sử.</div>
  if (points.length === 1) {
    return <div className="muted">Mới có 1 phiên dữ liệu — lịch sử sẽ hiện khi có thêm snapshot các ngày sau.</div>
  }

  const iw = W - PAD.l - PAD.r
  const ih = H - PAD.t - PAD.b
  const slot = iw / points.length
  const bw = Math.max(2, Math.min(14, slot * 0.62))
  const y = (score) => PAD.t + ih - (score / 10) * ih

  const closes = points.map((p) => p.close).filter((v) => v != null)
  const cmin = Math.min(...closes)
  const cmax = Math.max(...closes)
  const crange = cmax - cmin || 1
  const yc = (c) => PAD.t + ih - ((c - cmin) / crange) * ih * 0.9 - ih * 0.05
  const linePts = points
    .map((p, i) => (p.close == null ? null : `${(PAD.l + slot * (i + 0.5)).toFixed(1)},${yc(p.close).toFixed(1)}`))
    .filter(Boolean)
    .join(' ')

  const labelEvery = Math.ceil(points.length / 6)
  const first = points.find((p) => p.close != null)
  const last = [...points].reverse().find((p) => p.close != null)
  const periodChange = first && last && first.close ? ((last.close - first.close) / first.close) * 100 : null

  return (
    <div className="history">
      <div className="history-legend">
        <span><i className="lg-bar" /> Score</span>
        <span><i className="lg-line" /> Giá đóng cửa</span>
        {periodChange != null && (
          <span className="history-period">
            {points.length} phiên: <b className={periodChange >= 0 ? 'pos' : 'neg'}>{formatPct(periodChange)}</b>
          </span>
        )}
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="history-svg" role="img" aria-label="Lịch sử score và giá">
        {[0, 5, 8, 10].map((v) => (
          <g key={v}>
            <line x1={PAD.l} x2={W - PAD.r} y1={y(v)} y2={y(v)} className={`grid${v === 8 ? ' grid-strong' : ''}`} />
            <text x={PAD.l - 5} y={y(v) + 3} className="axis" textAnchor="end">{v}</text>
          </g>
        ))}
        {points.map((p, i) => {
          const cx = PAD.l + slot * (i + 0.5)
          const s = p.score ?? 0
          return (
            <g key={p.snap_day}>
              <rect
                x={cx - bw / 2}
                y={y(s)}
                width={bw}
                height={Math.max(1, PAD.t + ih - y(s))}
                rx="1.5"
                className={`bar band-${scoreBand(p.score)}`}
              >
                <title>{`${shortDate(p.snap_day)} · score ${p.score ?? '—'} · giá ${formatPrice(p.close)} (${formatPct(p.change_pct)})`}</title>
              </rect>
              {i % labelEvery === 0 && (
                <text x={cx} y={H - 5} className="axis" textAnchor="middle">{shortDate(p.snap_day)}</text>
              )}
            </g>
          )
        })}
        <polyline points={linePts} className="price-line" />
      </svg>
    </div>
  )
}
