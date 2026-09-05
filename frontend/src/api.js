const BASE = '/api'

async function getJson(path) {
  const res = await fetch(`${BASE}${path}`)
  if (!res.ok) {
    throw new Error(`Lỗi ${res.status}`)
  }
  return res.json()
}

export function fetchBaskets() {
  return getJson('/baskets')
}

export function fetchBasketStocks(id) {
  return getJson(`/baskets/${id}/stocks`)
}

export function fetchStatus() {
  return getJson('/status')
}

export async function triggerRefresh() {
  const res = await fetch(`${BASE}/refresh`, { method: 'POST' })
  if (!res.ok) throw new Error(`Lỗi ${res.status}`)
  return res.json()
}