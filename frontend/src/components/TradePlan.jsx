import React from 'react'
import { formatPct, formatPrice } from '../format.js'

/** Thước giá: cắt lỗ — vùng mua — giá hiện tại — mục tiêu, kèm hỗ trợ/kháng cự 20 phiên. */
export default function TradePlan({ s }) {
  const close = s.close
  const zone = Array.isArray(s.buy_zone) && s.buy_zone.length === 2 ? s.buy_zone : null
  const vals = [s.stop_loss, s.support_20d, s.resistance_20d, s.target, close, ...(zone || [])].filter(
    (v) => v != null && Number.isFinite(v)
  )
  if (close == null || vals.length < 3) return <div className="muted">Chưa đủ dữ liệu.</div>

  const lo = Math.min(...vals)
  const hi = Math.max(...vals)
  const span = hi - lo || 1
  const pos = (v) => `${(((v - lo) / span) * 100).toFixed(2)}%`
  const fromClose = (v) => (v == null || !close ? null : ((v - close) / close) * 100)
  const rr =
    s.target != null && s.stop_loss != null && close - s.stop_loss > 0
      ? (s.target - close) / (close - s.stop_loss)
      : null

  const rows = [
    { label: 'Mục tiêu', v: s.target, cls: 'pos' },
    { label: 'Kháng cự 20 phiên', v: s.resistance_20d },
    { label: 'Vùng mua', v: zone, cls: 'zone' },
    { label: 'Hỗ trợ 20 phiên', v: s.support_20d },
    { label: 'Cắt lỗ', v: s.stop_loss, cls: 'neg' },
  ]

  return (
    <div className="plan">
      <div className="plan-ruler" aria-hidden="true">
        {s.stop_loss != null && <span className="plan-risk" style={{ left: 0, width: pos(s.stop_loss) }} />}
        {zone && (
          <span
            className="plan-zone"
            style={{ left: pos(zone[0]), width: `calc(${pos(zone[1])} - ${pos(zone[0])})` }}
          />
        )}
        {s.support_20d != null && <span className="plan-tick" style={{ left: pos(s.support_20d) }} title="Hỗ trợ" />}
        {s.resistance_20d != null && (
          <span className="plan-tick" style={{ left: pos(s.resistance_20d) }} title="Kháng cự" />
        )}
        {s.target != null && <span className="plan-target" style={{ left: pos(s.target) }} />}
        <span className="plan-now" style={{ left: pos(close) }}>
          <span className="plan-now-label">{formatPrice(close)}</span>
        </span>
      </div>

      <div className="plan-rows">
        {rows.map((r) => (
          <div key={r.label} className="drawer-row">
            <span className="drawer-label">
              <i className={`plan-dot ${r.cls || ''}`} />
              {r.label}
            </span>
            <span className={`drawer-value ${r.cls === 'zone' ? '' : r.cls || ''}`}>
              {Array.isArray(r.v)
                ? `${formatPrice(r.v[0])} – ${formatPrice(r.v[1])}`
                : formatPrice(r.v)}
              {!Array.isArray(r.v) && r.v != null && (
                <span className="drawer-sub">{formatPct(fromClose(r.v))}</span>
              )}
            </span>
          </div>
        ))}
        <div className="drawer-row">
          <span className="drawer-label">ATR (14)</span>
          <span className="drawer-value">{formatPrice(s.atr14)}</span>
        </div>
        {rr != null && (
          <div className="drawer-row">
            <span className="drawer-label">Tỷ lệ lời/lỗ (từ giá hiện tại)</span>
            <span className="drawer-value">{rr.toFixed(2)} : 1</span>
          </div>
        )}
      </div>
    </div>
  )
}
