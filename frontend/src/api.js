const BASE = '/api'

async function getJson(path, { signal } = {}) {
  const res = await fetch(`${BASE}${path}`, { signal })
  if (!res.ok) {
    throw new Error(res.status >= 500 ? `Máy chủ lỗi (${res.status})` : `Lỗi ${res.status}`)
  }
  return res.json()
}

export function fetchBaskets() {
  return getJson('/baskets')
}

export function fetchBasketStocks(id, opts) {
  return getJson(`/baskets/${id}/stocks`, opts)
}

export function fetchStatus() {
  return getJson('/status')
}

export function fetchHistory(symbol, days = 30, opts) {
  return getJson(`/stocks/${encodeURIComponent(symbol)}/history?days=${days}`, opts)
}

/** Trả về { status: 'running' } hoặc { status: 'cooldown', retry_after: giây }. */
export async function triggerRefresh() {
  const res = await fetch(`${BASE}/refresh`, { method: 'POST' })
  if (res.status === 429) return res.json()
  if (!res.ok) throw new Error(`Lỗi ${res.status}`)
  return res.json()
}
