import React, { useCallback, useEffect, useRef, useState } from 'react'
import Sidebar from './components/Sidebar.jsx'
import StockTable from './components/StockTable.jsx'
import StockDetailDrawer from './components/StockDetailDrawer.jsx'
import { fetchBaskets, fetchBasketStocks, fetchStatus, triggerRefresh } from './api.js'
import { timeHM } from './format.js'

function useInterval(fn, ms) {
  const saved = useRef(fn)
  useEffect(() => {
    saved.current = fn
  }, [fn])
  useEffect(() => {
    if (ms === null) return undefined
    const id = setInterval(() => saved.current(), ms)
    return () => clearInterval(id)
  }, [ms])
}

export default function App() {
  const [baskets, setBaskets] = useState([])
  const [selectedId, setSelectedId] = useState(null)
  const [basketName, setBasketName] = useState('')
  const [stocks, setStocks] = useState([])
  const [snapDay, setSnapDay] = useState(null)
  const [updatedAt, setUpdatedAt] = useState(null)
  const [loadingBaskets, setLoadingBaskets] = useState(true)
  const [loadingStocks, setLoadingStocks] = useState(false)
  const [error, setError] = useState(null)
  const [status, setStatus] = useState(null)
  const [detail, setDetail] = useState(null)
  const [toast, setToast] = useState(null)
  const [refreshing, setRefreshing] = useState(false)
  const [sidebarOpen, setSidebarOpen] = useState(false)

  const showToast = useCallback((msg) => {
    setToast(msg)
    setTimeout(() => setToast(null), 3000)
  }, [])

  const loadBaskets = useCallback(async () => {
    try {
      const data = await fetchBaskets()
      setBaskets(data)
      setSelectedId((cur) => cur ?? (data.length ? data[0].id : null))
    } catch (err) {
      setError(err.message)
    } finally {
      setLoadingBaskets(false)
    }
  }, [])

  useEffect(() => {
    loadBaskets()
  }, [loadBaskets])

  const loadStocks = useCallback(
    async (id) => {
      setLoadingStocks(true)
      setError(null)
      try {
        const data = await fetchBasketStocks(id)
        setBasketName(data.basket_name)
        setStocks(data.stocks)
        setSnapDay(data.snap_day)
        setUpdatedAt(data.updated_at)
      } catch (err) {
        setError(err.message)
      } finally {
        setLoadingStocks(false)
      }
    },
    []
  )

  useEffect(() => {
    if (selectedId) loadStocks(selectedId)
  }, [selectedId, loadStocks])

  const loadStatus = useCallback(async () => {
    try {
      const data = await fetchStatus()
      setStatus(data)
      if (data.status === 'running') setRefreshing(true)
      else if (data.status === 'ok' || data.status === 'error' || data.status === 'idle')
        setRefreshing(false)
    } catch {
      // giữ nguyên trạng thái khi backend chưa sẵn sàng
    }
  }, [])

  useEffect(() => {
    loadStatus()
  }, [loadStatus])

  // Chỉ poll khi đang refresh (3s). Idle: KHÔNG poll — dựa vào sự kiện focus/visible
  // để nạp lại dữ liệu khi user quay lại tab (0 request khi tab nằm im).
  const pollMs = refreshing ? 3000 : null
  const prevStatusRef = useRef(null)

  // Chỉ reload stocks khi status chuyển running -> ok/error (không re-fetch liên tục)
  useEffect(() => {
    const prev = prevStatusRef.current
    prevStatusRef.current = status?.status
    if (prev === 'running' && (status?.status === 'ok' || status?.status === 'error') && selectedId) {
      loadStocks(selectedId)
      if (status?.status === 'ok') showToast('Đã cập nhật')
    }
  }, [status, selectedId, loadStocks, showToast])

  useInterval(loadStatus, pollMs)

  // Khi tab chuyển từ nền -> hiện (focus/visible): nạp lại status + dữ liệu rổ hiện tại
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        loadStatus()
        if (selectedId) loadStocks(selectedId)
      }
    }
    window.addEventListener('focus', onVisible)
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      window.removeEventListener('focus', onVisible)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [loadStatus, loadStocks, selectedId])

  const handleRefresh = useCallback(async () => {
    if (refreshing) return
    try {
      await triggerRefresh()
      setRefreshing(true)
      showToast('Đang cập nhật...')
    } catch (err) {
      showToast(`Lỗi: ${err.message}`)
    }
  }, [refreshing, showToast])

  const handleSelect = useCallback((id) => {
    setSelectedId(id)
    setDetail(null)
    setSidebarOpen(false)
  }, [])

  return (
    <div className="app">
      <Sidebar
        baskets={baskets}
        selectedId={selectedId}
        onSelect={handleSelect}
        open={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
      />
      <main className="main">
        <header className="main-header">
          <button
            className="hamburger"
            onClick={() => setSidebarOpen(true)}
            aria-label="Mở danh sách rổ"
          >
            ☰
          </button>
          <div className="main-header-info">
            <h1 className="main-title">{basketName || 'Dashboard'}</h1>
            <div className="main-meta">
              <span>Ngày dữ liệu: {snapDay || '—'}</span>
            </div>
          </div>
          <div className="main-actions">
            <div className={`status-pill${status?.status === 'error' ? ' error' : ''}`}>
              <span
                className={`status-dot${refreshing ? ' running' : ''}`}
                aria-hidden="true"
              />
              <span className="status-text">
                {refreshing
                  ? 'Đang cập nhật…'
                  : status?.status === 'error'
                    ? 'Lỗi cập nhật'
                    : `Cập nhật ${timeHM(updatedAt)}`}
              </span>
              {status?.message && <span className="status-tip">{status.message}</span>}
            </div>
            <button className={`refresh-btn${refreshing ? ' spinning' : ''}`} onClick={handleRefresh} disabled={refreshing}>
              {refreshing ? 'Đang cập nhật…' : '↻ Refresh'}
            </button>
          </div>
        </header>

        {error && <div className="main-error">{error}</div>}

        {loadingStocks || loadingBaskets ? (
          <div className="main-loading">Đang tải...</div>
        ) : (
          <StockTable stocks={stocks} onSelectRow={setDetail} />
        )}
      </main>

      {toast && <div className="toast">{toast}</div>}

      <StockDetailDrawer
        stock={detail}
        basketName={basketName}
        updatedAt={updatedAt}
        onClose={() => setDetail(null)}
      />
    </div>
  )
}