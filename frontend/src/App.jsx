import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Sidebar from './components/Sidebar.jsx'
import StockTable, { applyView } from './components/StockTable.jsx'
import StockDetailDrawer from './components/StockDetailDrawer.jsx'
import SummaryBar from './components/SummaryBar.jsx'
import { fetchBaskets, fetchBasketStocks, fetchStatus, triggerRefresh } from './api.js'
import { dateLabel, durationLabel, relativeTime, timeHM, timeLabel } from './format.js'

function useInterval(fn, ms) {
  const saved = useRef(fn)
  useEffect(() => {
    saved.current = fn
  }, [fn])
  useEffect(() => {
    if (ms == null) return undefined
    const id = setInterval(() => saved.current(), ms)
    return () => clearInterval(id)
  }, [ms])
}

/** Re-render định kỳ để "x phút trước" tự cập nhật. */
function useNow(ms = 30000) {
  const [now, setNow] = useState(Date.now())
  useInterval(() => setNow(Date.now()), ms)
  return now
}

const slugFromHash = () => decodeURIComponent(window.location.hash.replace(/^#\/?/, ''))

const DEFAULT_VIEW = { query: '', band: 'all', aboveMa: false, sort: { key: 'rank', dir: 'asc' } }

function isTypingTarget(el) {
  return el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable)
}

export default function App() {
  const [baskets, setBaskets] = useState([])
  const [loadingBaskets, setLoadingBaskets] = useState(true)
  const [basketsError, setBasketsError] = useState(null)
  const [selectedId, setSelectedId] = useState(null)

  const [data, setData] = useState(null) // { basket_name, snap_day, updated_at, stocks }
  const [loadingStocks, setLoadingStocks] = useState(false)
  const [stocksError, setStocksError] = useState(null)

  const [view, setView] = useState(DEFAULT_VIEW)
  const [detailSymbol, setDetailSymbol] = useState(null)
  const [status, setStatus] = useState(null)
  const [toast, setToast] = useState(null)
  const [sidebarOpen, setSidebarOpen] = useState(false)

  const searchRef = useRef(null)
  const stocksCtrl = useRef(null)
  const toastTimer = useRef(null)
  const now = useNow()

  const refreshing = status?.status === 'running'

  const showToast = useCallback((msg, tone = 'info') => {
    clearTimeout(toastTimer.current)
    setToast({ msg, tone })
    toastTimer.current = setTimeout(() => setToast(null), 3500)
  }, [])

  // ---- Rổ ----
  const loadBaskets = useCallback(async () => {
    setLoadingBaskets(true)
    setBasketsError(null)
    try {
      const list = await fetchBaskets()
      setBaskets(list)
      setSelectedId((cur) => {
        if (cur && list.some((b) => b.id === cur)) return cur
        const fromHash = list.find((b) => b.slug === slugFromHash())
        return (fromHash || list[0])?.id ?? null
      })
    } catch (err) {
      setBasketsError(err.message)
    } finally {
      setLoadingBaskets(false)
    }
  }, [])

  useEffect(() => {
    loadBaskets()
  }, [loadBaskets])

  const selectedBasket = useMemo(() => baskets.find((b) => b.id === selectedId), [baskets, selectedId])

  // Đồng bộ URL ↔ rổ đang chọn (giữ được khi reload / chia sẻ link)
  useEffect(() => {
    if (selectedBasket && slugFromHash() !== selectedBasket.slug) {
      window.history.replaceState(null, '', `#/${selectedBasket.slug}`)
    }
    document.title = selectedBasket ? `${selectedBasket.name} · VN Stock Dashboard` : 'VN Stock Dashboard'
  }, [selectedBasket])

  useEffect(() => {
    const onHash = () => {
      const b = baskets.find((x) => x.slug === slugFromHash())
      if (b) setSelectedId(b.id)
    }
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [baskets])

  // ---- Cổ phiếu của rổ (hủy request cũ khi đổi rổ nhanh để tránh race) ----
  const loadStocks = useCallback(async (id, { silent = false } = {}) => {
    if (!id) return
    stocksCtrl.current?.abort()
    const ctrl = new AbortController()
    stocksCtrl.current = ctrl
    if (!silent) setLoadingStocks(true)
    setStocksError(null)
    try {
      const d = await fetchBasketStocks(id, { signal: ctrl.signal })
      setData(d)
    } catch (err) {
      if (err.name !== 'AbortError') setStocksError(err.message)
    } finally {
      if (stocksCtrl.current === ctrl) setLoadingStocks(false)
    }
  }, [])

  useEffect(() => {
    if (selectedId) loadStocks(selectedId)
  }, [selectedId, loadStocks])

  // ---- Trạng thái cập nhật ----
  const loadStatus = useCallback(async () => {
    try {
      setStatus(await fetchStatus())
    } catch {
      // backend chưa sẵn sàng → giữ nguyên
    }
  }, [])

  useEffect(() => {
    loadStatus()
  }, [loadStatus])

  // Chỉ poll khi đang quét (3s). Lúc rảnh: nạp lại khi tab được focus.
  useInterval(loadStatus, refreshing ? 3000 : null)

  const prevStatus = useRef(null)
  useEffect(() => {
    const prev = prevStatus.current
    prevStatus.current = status?.status
    if (prev === 'running' && status && status.status !== 'running') {
      loadBaskets()
      if (selectedId) loadStocks(selectedId, { silent: true })
      if (status.status === 'ok') showToast('Đã cập nhật dữ liệu mới', 'ok')
      else showToast(`Cập nhật lỗi: ${status.message || 'không rõ'}`, 'error')
    }
  }, [status, selectedId, loadStocks, loadBaskets, showToast])

  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState !== 'visible') return
      loadStatus()
      if (selectedId) loadStocks(selectedId, { silent: true })
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [loadStatus, loadStocks, selectedId])

  const cooldownLeft = status?.cooldown_until
    ? Math.max(0, Math.round((new Date(status.cooldown_until).getTime() - now) / 1000))
    : 0

  const handleRefresh = useCallback(async () => {
    if (refreshing) return
    try {
      const res = await triggerRefresh()
      if (res.status === 'cooldown') {
        showToast(`Dữ liệu vừa được cập nhật. Thử lại sau ${durationLabel(res.retry_after || 60)}.`)
        loadStatus()
        return
      }
      setStatus((s) => ({ ...(s || {}), status: 'running', message: 'Đang quét…' }))
      showToast('Bắt đầu quét dữ liệu (~4 phút). Dữ liệu cũ vẫn xem được.')
    } catch (err) {
      showToast(`Lỗi: ${err.message}`, 'error')
    }
  }, [refreshing, showToast, loadStatus])

  // ---- Danh sách hiển thị + drawer ----
  const stocks = data?.stocks ?? []
  const rows = useMemo(() => applyView(stocks, view), [stocks, view])
  const onViewChange = useCallback((patch) => setView((v) => ({ ...v, ...patch })), [])

  const detailIndex = detailSymbol ? rows.findIndex((r) => r.symbol === detailSymbol) : -1
  const detail = detailIndex >= 0 ? rows[detailIndex] : stocks.find((s) => s.symbol === detailSymbol) || null
  const goPrev = detailIndex > 0 ? () => setDetailSymbol(rows[detailIndex - 1].symbol) : null
  const goNext = detailIndex >= 0 && detailIndex < rows.length - 1 ? () => setDetailSymbol(rows[detailIndex + 1].symbol) : null

  const handleSelectBasket = useCallback((id) => {
    setSelectedId(id)
    setDetailSymbol(null)
    setSidebarOpen(false)
  }, [])

  // ---- Phím tắt ----
  useEffect(() => {
    const onKey = (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return
      if (e.key === 'Escape') {
        if (detailSymbol) setDetailSymbol(null)
        else if (sidebarOpen) setSidebarOpen(false)
        else if (isTypingTarget(document.activeElement)) document.activeElement.blur()
        return
      }
      if (isTypingTarget(document.activeElement)) return
      if (e.key === '/') {
        e.preventDefault()
        searchRef.current?.focus()
      } else if (detailSymbol && (e.key === 'ArrowLeft' || e.key === 'k')) {
        goPrev?.()
      } else if (detailSymbol && (e.key === 'ArrowRight' || e.key === 'j')) {
        goNext?.()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [detailSymbol, sidebarOpen, goPrev, goNext])

  const updatedAt = data?.updated_at || status?.last_success
  const statusTone = refreshing ? 'running' : status?.status === 'error' ? 'error' : 'ok'
  const statusText = refreshing
    ? 'Đang cập nhật…'
    : status?.status === 'error'
      ? 'Lần cập nhật gần nhất lỗi'
      : updatedAt
        ? `Cập nhật ${relativeTime(updatedAt, now)}`
        : 'Chưa có dữ liệu'

  return (
    <div className="app">
      <Sidebar
        baskets={baskets}
        selectedId={selectedId}
        onSelect={handleSelectBasket}
        open={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
        loading={loadingBaskets}
      />

      <main className="main">
        <header className="main-header">
          <button className="icon-btn hamburger" onClick={() => setSidebarOpen(true)} aria-label="Mở danh sách rổ">
            ☰
          </button>
          <div className="main-header-info">
            <div className="main-eyebrow">
              {selectedBasket ? (selectedBasket.kind === 'index' ? 'Chỉ số' : 'Ngành') : 'Rổ'}
            </div>
            <h1 className="main-title">{data?.basket_name || selectedBasket?.name || 'Dashboard'}</h1>
            <div className="main-meta">
              <span>Phiên dữ liệu {dateLabel(data?.snap_day)}</span>
              {status?.next_run && !refreshing && (
                <span className="hide-sm"> · Lần quét tới {timeLabel(status.next_run)}</span>
              )}
            </div>
          </div>

          <div className="main-actions">
            <div className={`status-pill tone-${statusTone}`} tabIndex={0}>
              <span className="status-dot" aria-hidden="true" />
              <span className="status-text">{statusText}</span>
              <div className="status-tip" role="tooltip">
                {updatedAt && <div>Thành công lúc: {timeLabel(updatedAt)}</div>}
                {status?.message && <div>{status.message}</div>}
                {status?.next_run && <div>Lịch tiếp theo: {timeLabel(status.next_run)}</div>}
              </div>
            </div>
            <button
              className={`btn btn-primary refresh-btn${refreshing ? ' is-loading' : ''}`}
              onClick={handleRefresh}
              disabled={refreshing || cooldownLeft > 0}
              title={
                cooldownLeft > 0
                  ? `Vừa cập nhật lúc ${timeHM(updatedAt)} — có thể quét lại sau ${durationLabel(cooldownLeft)}`
                  : 'Quét lại dữ liệu từ vnstock'
              }
            >
              <span className="refresh-icon" aria-hidden="true">↻</span>
              {refreshing ? 'Đang quét…' : cooldownLeft > 0 ? `Chờ ${durationLabel(cooldownLeft)}` : 'Cập nhật'}
            </button>
          </div>
        </header>

        {refreshing && <div className="progress-line" aria-hidden="true" />}

        {basketsError && (
          <div className="alert alert-error">
            Không tải được danh sách rổ: {basketsError}{' '}
            <button className="link-btn" onClick={loadBaskets}>
              Thử lại
            </button>
          </div>
        )}

        <SummaryBar stocks={stocks} activeBand={view.band} onPickBand={(band) => onViewChange({ band })} />

        <StockTable
          ref={searchRef}
          rows={rows}
          total={stocks.length}
          loading={loadingStocks || (loadingBaskets && !data)}
          error={stocksError}
          onRetry={() => loadStocks(selectedId)}
          view={view}
          onViewChange={onViewChange}
          selectedSymbol={detailSymbol}
          onSelectRow={(s) => setDetailSymbol(s.symbol)}
        />

        <footer className="main-foot">
          Score 0–10 = Tăng giá (3) + KL xác nhận phiên tăng (3) + Giá trên MA20 (2) + RSI14 48–72 (2). Phím tắt:{' '}
          <kbd className="kbd">/</kbd> tìm · <kbd className="kbd">←</kbd>
          <kbd className="kbd">→</kbd> chuyển mã · <kbd className="kbd">Esc</kbd> đóng.
        </footer>
      </main>

      {toast && (
        <div className={`toast tone-${toast.tone}`} role="status">
          {toast.msg}
        </div>
      )}

      <StockDetailDrawer
        stock={detail}
        basketName={data?.basket_name}
        updatedAt={updatedAt}
        onClose={() => setDetailSymbol(null)}
        onPrev={goPrev}
        onNext={goNext}
        position={detailIndex >= 0 ? `${detailIndex + 1} / ${rows.length}` : ''}
      />
    </div>
  )
}
