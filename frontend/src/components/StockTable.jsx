import React, { useMemo, useState } from 'react'
import Sparkline from './Sparkline.jsx'
import ScoreBar from './ScoreBar.jsx'
import { formatNumber, formatPct, formatChange, pctClass } from '../format.js'

export default function StockTable({ stocks, onSelectRow }) {
  const [query, setQuery] = useState('')

  const filtered = useMemo(() => {
    if (!query.trim()) return stocks
    const q = query.trim().toLowerCase()
    return stocks.filter(
      (s) =>
        (s.symbol || '').toLowerCase().includes(q) ||
        (s.company_name || '').toLowerCase().includes(q)
    )
  }, [stocks, query])

  if (!stocks || stocks.length === 0) {
    return <div className="table-empty">Chưa có dữ liệu cho rổ này. Bấm Refresh để cập nhật.</div>
  }

  return (
    <div className="table-wrap">
      <div className="table-toolbar">
        <input
          className="table-search"
          type="search"
          placeholder="Tìm mã hoặc tên công ty…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <span className="table-count">
          {filtered.length}/{stocks.length} mã
        </span>
      </div>

      <div className="table-scroll">
        <table className="stock-table">
          <thead>
            <tr>
              <th className="col-symbol">Mã</th>
              <th className="col-num col-price">Giá</th>
              <th className="col-num col-trend hide-mobile">Xu hướng</th>
              <th className="col-num col-change">+/−</th>
              <th className="col-num col-changepct">%</th>
              <th className="col-num col-kl hide-mobile">KL</th>
              <th className="col-num col-volratio hide-mobile">KL/avg10</th>
              <th className="col-num col-rsi hide-mobile">RSI14</th>
              <th className="col-num col-ma20 hide-mobile">MA20</th>
              <th className="col-num col-score">Score</th>
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 && (
              <tr>
                <td colSpan={10} className="table-no-result">
                  Không tìm thấy mã nào khớp "{query}"
                </td>
              </tr>
            )}
            {filtered.map((s) => (
              <tr key={s.symbol} className="stock-row" onClick={() => onSelectRow(s)}>
                <td className="col-symbol">
                  <div className="symbol">
                    <span className="symbol-code">{s.symbol}</span>
                    {s.company_name && (
                      <span className="symbol-name" title={s.company_name}>
                        {s.company_name}
                      </span>
                    )}
                  </div>
                </td>
                <td className="num col-price">{formatNumber(s.close)}</td>
                <td className="col-trend hide-mobile">
                  <Sparkline data={s.trend_5d} width={60} height={24} />
                </td>
                <td className={`num col-change ${pctClass(s.change_pct)}`}>
                  {formatChange(s.change)}
                </td>
                <td className={`num col-changepct ${pctClass(s.change_pct)}`}>{formatPct(s.change_pct)}</td>
                <td className="num col-kl hide-mobile">{formatNumber(s.volume)}</td>
                <td className="num col-volratio hide-mobile">{s.vol_vs_avg10 || '—'}</td>
                <td className="num col-rsi hide-mobile">{s.rsi_14 ?? '—'}</td>
                <td className="num col-ma20 hide-mobile">
                  {s.above_ma20 === null || s.above_ma20 === undefined
                    ? '—'
                    : s.above_ma20
                      ? 'Trên'
                      : 'Dưới'}
                </td>
                <td className="num col-score">
                  <ScoreBar score={s.score} scoreMax={s.score_max} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}