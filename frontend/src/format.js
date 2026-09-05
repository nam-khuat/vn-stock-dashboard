export function formatNumber(v) {
  if (v === null || v === undefined || Number.isNaN(v)) return '—'
  return Number(v).toLocaleString('vi-VN')
}

export function formatPct(v) {
  if (v === null || v === undefined || Number.isNaN(v)) return '—'
  return `${v > 0 ? '+' : ''}${v.toFixed(2)}%`
}

export function formatChange(v) {
  if (v === null || v === undefined || Number.isNaN(v)) return '—'
  const sign = v > 0 ? '+' : v < 0 ? '-' : ''
  return `${sign}${Math.abs(v).toFixed(2)}`
}

export function pctClass(v) {
  if (v === null || v === undefined || Number.isNaN(v)) return ''
  if (v > 0) return 'pos'
  if (v < 0) return 'neg'
  return 'flat'
}

export function scoreClass(v) {
  if (v === null || v === undefined || Number.isNaN(v)) return 'score-band-none'
  if (v >= 8) return 'score-band-high'
  if (v >= 5) return 'score-band-mid'
  return 'score-band-low'
}

export function timeHM(iso) {
  if (!iso) return '—'
  const d = new Date(iso)
  return d.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })
}

export function timeLabel(iso) {
  if (!iso) return '—'
  const d = new Date(iso)
  return d.toLocaleString('vi-VN')
}