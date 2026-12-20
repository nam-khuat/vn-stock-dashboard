import React, { useEffect, useRef, useState } from 'react'
import ScoreBreakdown from './ScoreBreakdown.jsx'
import ScoreBar from './ScoreBar.jsx'
import Sparkline from './Sparkline.jsx'
import ScoreHistoryChart from './ScoreHistoryChart.jsx'
import TradePlan from './TradePlan.jsx'
import { fetchHistory } from '../api.js'
import {
  dateLabel,
  formatChange,
  formatPct,
  formatPrice,
  formatVolume,
  formatRatio,
  parseRatio,
  pctClass,
  scoreBandClass,
  timeLabel,
} from '../format.js'

function Section({ title, aside, children }) {
  return (
    <section className="drawer-section">
      <div className="drawer-section-head">
        <h4>{title}</h4>
        {aside}
      </div>
      {children}
    </section>
  )
}

function Stat({ label, value, cls, sub }) {
  return (
    <div className="stat">
      <span className="stat-label">{label}</span>
      <span className={`stat-value ${cls || ''}`}>{value}</span>
      {sub && <span className="stat-sub">{sub}</span>}
    </div>
  )
}

function useHistory(symbol) {
  const [state, setState] = useState({ points: null, loading: false, error: null })
  useEffect(() => {
    if (!symbol) return undefined
    const ctrl = new AbortController()
    setState({ points: null, loading: true, error: null })
    fetchHistory(symbol, 30, { signal: ctrl.signal })
      .then((d) => setState({ points: d.points, loading: false, error: null }))
      .catch((e) => {
        if (e.name !== 'AbortError') setState({ points: null, loading: false, error: e.message })
      })
    return () => ctrl.abort()
  }, [symbol])
  return state
}

export default function StockDetailDrawer({ stock, basketName, updatedAt, onClose, onPrev, onNext, position }) {
  const closeRef = useRef(null)
  const bodyRef = useRef(null)
  const history = useHistory(stock?.symbol)

  useEffect(() => {
    if (stock) {
      closeRef.current?.focus({ preventScroll: true })
      bodyRef.current?.scrollTo({ top: 0 })
    }
  }, [stock?.symbol]) // eslint-disable-line react-hooks/exhaustive-deps

  if (!stock) return null
  const s = stock
  const ratio = parseRatio(s.vol_vs_avg10)
  const range = s.high != null && s.low != null && s.high > s.low ? ((s.close - s.low) / (s.high - s.low)) * 100 : null

  return (
    <div className="drawer-overlay" onClick={onClose}>
      <aside
        className="drawer"
        role="dialog"
        aria-modal="true"
        aria-label={`Chi tiết ${s.symbol}`}
        onClick={(e) => e.stopPropagation()}
      >
        <header className="drawer-header">
          <div className="drawer-nav">
            <button className="icon-btn" onClick={onPrev} disabled={!onPrev} aria-label="Mã trước" title="Mã trước (←)">
              ‹
            </button>
            <span className="drawer-pos">{position}</span>
            <button className="icon-btn" onClick={onNext} disabled={!onNext} aria-label="Mã sau" title="Mã sau (→)">
              ›
            </button>
          </div>
          <button ref={closeRef} className="icon-btn" onClick={onClose} aria-label="Đóng" title="Đóng (Esc)">
            ×
          </button>
        </header>

        <div className="drawer-body" ref={bodyRef}>
          <div className="drawer-hero">
            <div className="drawer-hero-main">
              <div className="drawer-title">
                <span className="symbol-code-lg">{s.symbol}</span>
                <span className="tag">{basketName}</span>
              </div>
              <div className="drawer-company">{s.company_name || '—'}</div>
            </div>
            <div className="drawer-price">
              <div className={`price-lg ${pctClass(s.change_pct)}`}>{formatPrice(s.close)}</div>
              <div className={`price-change ${pctClass(s.change_pct)}`}>
                {formatChange(s.change)} ({formatPct(s.change_pct)})
              </div>
            </div>
          </div>

          <div className="drawer-meta">
            Phiên {dateLabel(s.trade_date)} · cập nhật {timeLabel(updatedAt)}
          </div>

          {s.error && <div className="alert alert-error">⚠ {s.error}</div>}

          <Section title="Score" aside={<ScoreBar score={s.score} scoreMax={s.score_max} size="lg" />}>
            <ScoreBreakdown breakdown={s.score_breakdown} bandClass={scoreBandClass(s.score)} />
          </Section>

          <Section title="Lịch sử 30 phiên gần nhất">
            <ScoreHistoryChart {...history} />
          </Section>

          <Section title="Phiên gần nhất">
            <div className="stat-grid">
              <Stat label="Mở cửa" value={formatPrice(s.open)} />
              <Stat label="Cao nhất" value={formatPrice(s.high)} />
              <Stat label="Thấp nhất" value={formatPrice(s.low)} />
              <Stat label="Khối lượng" value={formatVolume(s.volume)} sub={`tb10: ${formatVolume(s.avg_vol_10)}`} />
              <Stat
                label="KL / tb10"
                value={formatRatio(ratio)}
                cls={ratio >= 1.5 ? 'accent' : ''}
              />
              <Stat label="RSI (14)" value={s.rsi_14 ?? '—'} />
            </div>
            {range != null && (
              <div className="day-range" title="Vị trí giá đóng cửa trong biên độ phiên">
                <span className="muted">{formatPrice(s.low)}</span>
                <span className="day-range-track">
                  <span className="day-range-dot" style={{ left: `${Math.min(100, Math.max(0, range))}%` }} />
                </span>
                <span className="muted">{formatPrice(s.high)}</span>
              </div>
            )}
          </Section>

          <Section title="Xu hướng">
            <div className="drawer-row">
              <span className="drawer-label">MA20</span>
              <span className="drawer-value">
                {formatPrice(s.ma20)}{' '}
                {s.above_ma20 != null && (
                  <span className={`ma-tag ${s.above_ma20 ? 'up' : 'down'}`}>{s.above_ma20 ? 'Giá trên' : 'Giá dưới'}</span>
                )}
              </span>
            </div>
            <div className="trend-block">
              <Sparkline data={s.trend_5d} width={320} height={56} fill />
              {s.trend_5d?.length > 0 && (
                <div className="trend-values">
                  {s.trend_5d.map((v, i) => (
                    <span key={i} className="trend-value">
                      {formatPrice(v)}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </Section>

          <Section title="Mốc giá kỹ thuật">
            <TradePlan s={s} />
            <p className="disclaimer">
              Các mốc tính tự động từ ATR14, MA10 và đỉnh/đáy 20 phiên. Chỉ để tham khảo, không phải khuyến nghị đầu tư.
            </p>
          </Section>
        </div>
      </aside>
    </div>
  )
}
