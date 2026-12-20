import React, { forwardRef } from 'react'
import Sparkline from './Sparkline.jsx'
import ScoreBar from './ScoreBar.jsx'
import {
  SCORE_BANDS,
  formatChange,
  formatPct,
  formatPrice,
  formatVolume,
  formatRatio,
  parseRatio,
  pctClass,
} from '../format.js'

const SORTERS = {
  rank: (s) => s._rank,
  symbol: (s) => s.symbol,
  close: (s) => s.close,
  change_pct: (s) => s.change_pct,
  volume: (s) => s.volume,
  vol_ratio: (s) => parseRatio(s.vol_vs_avg10),
  rsi_14: (s) => s.rsi_14,
  score: (s) => s.score,
}

/** Lọc + sắp xếp. Giá trị null luôn nằm cuối bất kể chiều sắp xếp. */
export function applyView(stocks, { query, band, aboveMa, sort }) {
  const q = query.trim().toLowerCase()
  const bandDef = SCORE_BANDS.find((b) => b.key === band)
  let rows = stocks.map((s, i) => ({ ...s, _rank: i + 1 }))
  if (q) {
    rows = rows.filter(
      (s) => (s.symbol || '').toLowerCase().includes(q) || (s.company_name || '').toLowerCase().includes(q)
    )
  }
  if (bandDef) rows = rows.filter((s) => s.score != null && bandDef.test(s.score))
  if (aboveMa) rows = rows.filter((s) => s.above_ma20)

  const get = SORTERS[sort.key] || SORTERS.rank
  const dir = sort.dir === 'asc' ? 1 : -1
  rows.sort((a, b) => {
    const va = get(a)
    const vb = get(b)
    if (va == null && vb == null) return a._rank - b._rank
    if (va == null) return 1
    if (vb == null) return -1
    if (typeof va === 'string') return va.localeCompare(vb) * dir
    if (va === vb) return a._rank - b._rank
    return (va - vb) * dir
  })
  return rows
}

const COLUMNS = [
  { key: 'rank', label: '#', className: 'col-rank', num: true, firstDir: 'asc' },
  { key: 'symbol', label: 'Mã', className: 'col-symbol', firstDir: 'asc' },
  { key: 'close', label: 'Giá', className: 'col-price', num: true },
  { key: null, label: '5 phiên', className: 'col-trend hide-md', num: true },
  { key: null, label: '+/−', className: 'col-change hide-lg', num: true },
  { key: 'change_pct', label: '%', className: 'col-changepct', num: true },
  { key: 'volume', label: 'KL', className: 'col-kl hide-lg', num: true },
  { key: 'vol_ratio', label: 'KL/tb10', className: 'col-volratio hide-mobile', num: true },
  { key: 'rsi_14', label: 'RSI14', className: 'col-rsi hide-mobile', num: true },
  { key: null, label: 'MA20', className: 'col-ma20 hide-md' },
  { key: 'score', label: 'Score', className: 'col-score', num: true },
]

function rsiClass(v) {
  if (v == null) return ''
  if (v >= 70) return 'rsi-hot'
  if (v <= 30) return 'rsi-cold'
  if (v >= 48 && v <= 72) return 'rsi-ok'
  return ''
}

function SkeletonRows({ n = 12 }) {
  return Array.from({ length: n }).map((_, i) => (
    <tr key={i} className="skeleton-row">
      {COLUMNS.map((c, j) => (
        <td key={j} className={c.className}>
          <span className="skeleton" style={{ width: c.key === 'symbol' ? '70%' : '60%' }} />
        </td>
      ))}
    </tr>
  ))
}

const StockTable = forwardRef(function StockTable(
  { rows, total, loading, view, onViewChange, selectedSymbol, onSelectRow, onRetry, error },
  searchRef
) {
  const { query, band, aboveMa, sort } = view
  const filtersActive = query || band !== 'all' || aboveMa

  const toggleSort = (col) => {
    if (!col.key) return
    if (sort.key === col.key) {
      onViewChange({ sort: { key: col.key, dir: sort.dir === 'desc' ? 'asc' : 'desc' } })
    } else {
      onViewChange({ sort: { key: col.key, dir: col.firstDir || 'desc' } })
    }
  }

  return (
    <div className="table-wrap">
      <div className="table-toolbar">
        <div className="search-box">
          <span className="search-icon" aria-hidden="true">⌕</span>
          <input
            ref={searchRef}
            className="input table-search"
            type="search"
            placeholder="Tìm mã hoặc tên công ty…"
            value={query}
            onChange={(e) => onViewChange({ query: e.target.value })}
            aria-label="Tìm mã"
          />
          <kbd className="kbd hide-mobile">/</kbd>
        </div>

        <div className="chips" role="group" aria-label="Lọc theo score">
          <button className={`chip${band === 'all' ? ' active' : ''}`} onClick={() => onViewChange({ band: 'all' })}>
            Tất cả
          </button>
          {SCORE_BANDS.map((b) => (
            <button
              key={b.key}
              className={`chip chip-${b.key}${band === b.key ? ' active' : ''}`}
              onClick={() => onViewChange({ band: band === b.key ? 'all' : b.key })}
              title={`Score ${b.hint}`}
            >
              <span className="chip-dot" />
              {b.label}
              <span className="chip-hint">{b.hint}</span>
            </button>
          ))}
          <button
            className={`chip${aboveMa ? ' active' : ''}`}
            onClick={() => onViewChange({ aboveMa: !aboveMa })}
            aria-pressed={aboveMa}
          >
            Trên MA20
          </button>
        </div>

        <span className="table-count">
          {rows.length}/{total} mã
        </span>
      </div>

      <div className="table-scroll">
        <table className="stock-table">
          <thead>
            <tr>
              {COLUMNS.map((c) => {
                const active = Boolean(c.key) && sort.key === c.key
                const ariaSort = active ? (sort.dir === 'asc' ? 'ascending' : 'descending') : undefined
                return (
                  <th
                    key={c.label}
                    className={`${c.className}${c.num ? ' col-num' : ''}${c.key ? ' sortable' : ''}${active ? ' sorted' : ''}`}
                    aria-sort={ariaSort}
                  >
                    {c.key ? (
                      <button className="th-btn" onClick={() => toggleSort(c)}>
                        {c.label}
                        <span className="sort-ind" aria-hidden="true">
                          {active ? (sort.dir === 'asc' ? '▲' : '▼') : '↕'}
                        </span>
                      </button>
                    ) : (
                      c.label
                    )}
                  </th>
                )
              })}
            </tr>
          </thead>
          <tbody>
            {loading && <SkeletonRows />}

            {!loading && error && (
              <tr>
                <td colSpan={COLUMNS.length} className="table-state">
                  <div className="state-title">Không tải được dữ liệu</div>
                  <div className="muted">{error}</div>
                  <button className="btn btn-ghost" onClick={onRetry}>
                    Thử lại
                  </button>
                </td>
              </tr>
            )}

            {!loading && !error && total === 0 && (
              <tr>
                <td colSpan={COLUMNS.length} className="table-state">
                  <div className="state-title">Chưa có dữ liệu cho rổ này</div>
                  <div className="muted">Bấm “Cập nhật” để quét dữ liệu mới nhất.</div>
                </td>
              </tr>
            )}

            {!loading && !error && total > 0 && rows.length === 0 && (
              <tr>
                <td colSpan={COLUMNS.length} className="table-state">
                  <div className="state-title">Không có mã nào khớp bộ lọc</div>
                  {filtersActive && (
                    <button
                      className="btn btn-ghost"
                      onClick={() => onViewChange({ query: '', band: 'all', aboveMa: false })}
                    >
                      Xóa bộ lọc
                    </button>
                  )}
                </td>
              </tr>
            )}

            {!loading &&
              !error &&
              rows.map((s) => {
                const ratio = parseRatio(s.vol_vs_avg10)
                return (
                  <tr
                    key={s.symbol}
                    className={`stock-row${s.symbol === selectedSymbol ? ' selected' : ''}${s.error ? ' has-error' : ''}`}
                    onClick={() => onSelectRow(s)}
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault()
                        onSelectRow(s)
                      }
                    }}
                  >
                    <td className="num col-rank">{s._rank}</td>
                    <td className="col-symbol">
                      <div className="symbol">
                        <span className="symbol-code">
                          {s.symbol}
                          {s.error && (
                            <span className="badge badge-error" title={s.error}>
                              {s.close != null ? 'cũ' : 'lỗi'}
                            </span>
                          )}
                        </span>
                        {s.company_name && (
                          <span className="symbol-name" title={s.company_name}>
                            {s.company_name}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className={`num col-price ${pctClass(s.change_pct)}`}>{formatPrice(s.close)}</td>
                    <td className="col-trend hide-md">
                      <Sparkline data={s.trend_5d} width={64} height={24} />
                    </td>
                    <td className={`num col-change hide-lg ${pctClass(s.change_pct)}`}>{formatChange(s.change)}</td>
                    <td className="num col-changepct">
                      <span className={`pct-pill ${pctClass(s.change_pct)}`}>{formatPct(s.change_pct)}</span>
                    </td>
                    <td className="num col-kl hide-lg">{formatVolume(s.volume)}</td>
                    <td className={`num col-volratio hide-mobile${ratio >= 1.5 ? ' vol-hot' : ratio >= 1.2 ? ' vol-warm' : ''}`}>
                      {formatRatio(ratio)}
                    </td>
                    <td className={`num col-rsi hide-mobile ${rsiClass(s.rsi_14)}`}>{s.rsi_14 ?? '—'}</td>
                    <td className="col-ma20 hide-md">
                      {s.above_ma20 == null ? (
                        '—'
                      ) : (
                        <span className={`ma-tag ${s.above_ma20 ? 'up' : 'down'}`}>{s.above_ma20 ? 'Trên' : 'Dưới'}</span>
                      )}
                    </td>
                    <td className="num col-score">
                      <ScoreBar score={s.score} scoreMax={s.score_max} />
                    </td>
                  </tr>
                )
              })}
          </tbody>
        </table>
      </div>
    </div>
  )
})

export default StockTable
