const isNil = (v) => v === null || v === undefined || Number.isNaN(v)

// Theo thói quen bảng điện VN: dấu chấm thập phân, dấu phẩy ngăn nghìn (43.90 · 1,250,000).
const LOCALE = 'en-US'

export function formatNumber(v, digits) {
  if (isNil(v)) return '—'
  const opts = digits === undefined ? {} : { minimumFractionDigits: digits, maximumFractionDigits: digits }
  return Number(v).toLocaleString(LOCALE, opts)
}

/** Giá vnstock tính theo nghìn đồng → luôn hiển thị 2 chữ số thập phân cho thẳng cột. */
export function formatPrice(v) {
  return formatNumber(v, 2)
}

/** Khối lượng rút gọn: 1.25 tr · 850 N */
export function formatVolume(v) {
  if (isNil(v)) return '—'
  const n = Number(v)
  if (Math.abs(n) >= 1e6) return `${(n / 1e6).toLocaleString(LOCALE, { maximumFractionDigits: 2 })} tr`
  if (Math.abs(n) >= 1e3) return `${(n / 1e3).toLocaleString(LOCALE, { maximumFractionDigits: 0 })} N`
  return n.toLocaleString(LOCALE)
}

export function formatPct(v) {
  if (isNil(v)) return '—'
  return `${v > 0 ? '+' : ''}${Number(v).toFixed(2)}%`
}

export function formatChange(v) {
  if (isNil(v)) return '—'
  const sign = v > 0 ? '+' : v < 0 ? '−' : ''
  return `${sign}${Math.abs(v).toFixed(2)}`
}

export function pctClass(v) {
  if (isNil(v)) return ''
  if (v > 0) return 'pos'
  if (v < 0) return 'neg'
  return 'flat'
}

/** "1.85x" → 1.85 */
export function parseRatio(v) {
  if (isNil(v)) return null
  const n = parseFloat(String(v))
  return Number.isFinite(n) ? n : null
}

export const SCORE_BANDS = [
  { key: 'high', label: 'Mạnh', hint: '8–10', test: (s) => s >= 8 },
  { key: 'mid', label: 'Khá', hint: '5–7', test: (s) => s >= 5 && s < 8 },
  { key: 'low', label: 'Yếu', hint: '0–4', test: (s) => s < 5 },
]

export function scoreBand(v) {
  if (isNil(v)) return 'none'
  return SCORE_BANDS.find((b) => b.test(v))?.key ?? 'none'
}

export function scoreBandClass(v) {
  return `score-band-${scoreBand(v)}`
}

export function timeHM(iso) {
  if (!iso) return '—'
  return new Date(iso).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })
}

export function timeLabel(iso) {
  if (!iso) return '—'
  return new Date(iso).toLocaleString('vi-VN', {
    hour: '2-digit',
    minute: '2-digit',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  })
}

/** "2025-09-05" → "05/09/2025" */
export function dateLabel(d) {
  if (!d) return '—'
  const [y, m, day] = String(d).split('-')
  return y && m && day ? `${day}/${m}/${y}` : String(d)
}

export function shortDate(d) {
  if (!d) return ''
  const [, m, day] = String(d).split('-')
  return `${day}/${m}`
}

export function relativeTime(iso, now = Date.now()) {
  if (!iso) return '—'
  const diff = Math.round((now - new Date(iso).getTime()) / 1000)
  const future = diff < 0
  const s = Math.abs(diff)
  let text
  if (s < 45) text = 'vài giây'
  else if (s < 3600) text = `${Math.round(s / 60)} phút`
  else if (s < 86400) text = `${Math.round(s / 3600)} giờ`
  else text = `${Math.round(s / 86400)} ngày`
  return future ? `sau ${text}` : `${text} trước`
}

export function formatRatio(r) {
  return r == null ? '—' : `${r.toFixed(2)}x`
}

export function durationLabel(seconds) {
  const m = Math.ceil(seconds / 60)
  return m <= 1 ? '1 phút' : `${m} phút`
}
