import React from 'react'
import ScoreBreakdown from './ScoreBreakdown.jsx'
import ScoreBar, { scoreBandClass } from './ScoreBar.jsx'
import Sparkline from './Sparkline.jsx'
import { formatNumber, formatPct, pctClass, timeLabel } from '../format.js'

function FieldSet({ title, children }) {
  return (
    <section className="drawer-section">
      <h4>{title}</h4>
      {children}
    </section>
  )
}

function Row({ label, value, valueClass }) {
  return (
    <div className="drawer-row">
      <span className="drawer-label">{label}</span>
      <span className={`drawer-value ${valueClass || ''}`}>{value}</span>
    </div>
  )
}

export default function StockDetailDrawer({ stock, basketName, updatedAt, onClose }) {
  if (!stock) return null

  return (
    <div className="drawer-overlay" onClick={onClose}>
      <div className="drawer" onClick={(e) => e.stopPropagation()}>
        <div className="drawer-header">
          <div>
            <div className="drawer-title">
              <span className="symbol-code-lg">{stock.symbol}</span>
              <ScoreBar score={stock.score} scoreMax={stock.score_max} showNum showDen />
            </div>
            <div className="drawer-subtitle">
              {stock.company_name || '—'} · {basketName}
            </div>
            <div className="drawer-subtitle">
              Ngày dữ liệu: {stock.trade_date || '—'} · Cập nhật:{' '}
              {timeLabel(updatedAt)}
            </div>
          </div>
          <button className="drawer-close" onClick={onClose}>
            ×
          </button>
        </div>

        {stock.error && (
          <div className="drawer-error">Lỗi: {stock.error}</div>
        )}

        <FieldSet title="Giá phiên gần nhất">
          <Row label="Open" value={formatNumber(stock.open)} />
          <Row label="High" value={formatNumber(stock.high)} />
          <Row label="Low" value={formatNumber(stock.low)} />
          <Row label="Close" value={formatNumber(stock.close)} />
          <Row
            label="Thay đổi"
            value={formatPct(stock.change_pct)}
            valueClass={pctClass(stock.change_pct)}
          />
        </FieldSet>

        <FieldSet title="Phân tích score">
          <ScoreBreakdown breakdown={stock.score_breakdown} bandClass={scoreBandClass(stock.score)} />
        </FieldSet>

        <FieldSet title="Thanh khoản">
          <Row label="Khối lượng" value={formatNumber(stock.volume)} />
          <Row label="KL trung bình 10 phiên" value={formatNumber(stock.avg_vol_10)} />
          <Row label="Tỷ lệ so tb10" value={stock.vol_vs_avg10 || '—'} />
        </FieldSet>

        <FieldSet title="Kỹ thuật">
          <Row label="RSI (14)" value={stock.rsi_14 ?? '—'} />
          <Row
            label="MA20"
            value={`${formatNumber(stock.ma20)} (${stock.above_ma20 == null ? '—' : stock.above_ma20 ? 'trên' : 'dưới'})`}
          />
          <div className="drawer-row">
            <span className="drawer-label">Xu hướng 5 phiên</span>
            <Sparkline data={stock.trend_5d} />
          </div>
          {stock.trend_5d && stock.trend_5d.length > 0 && (
            <div className="trend-values">
              {stock.trend_5d.map((v, i) => (
                <span key={i} className="trend-value">
                  {formatNumber(v)}
                </span>
              ))}
            </div>
          )}
        </FieldSet>

        <FieldSet title="Khuyến nghị kỹ thuật">
          <Row label="Hỗ trợ 20 phiên" value={formatNumber(stock.support_20d)} />
          <Row label="Kháng cự 20 phiên" value={formatNumber(stock.resistance_20d)} />
          <Row label="ATR (14)" value={formatNumber(stock.atr14)} />
          <Row
            label="Vùng mua"
            value={
              stock.buy_zone
                ? `${formatNumber(stock.buy_zone[0])} – ${formatNumber(stock.buy_zone[1])}`
                : '—'
            }
          />
          <Row label="Cắt lỗ" value={formatNumber(stock.stop_loss)} />
          <Row label="Target" value={formatNumber(stock.target)} />
        </FieldSet>
      </div>
    </div>
  )
}