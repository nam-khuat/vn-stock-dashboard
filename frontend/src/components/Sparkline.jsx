import React, { useId } from 'react'

export default function Sparkline({ data, width = 120, height = 32, fill = false }) {
  const gid = useId()
  if (!data || data.length < 2) return <span className="sparkline-empty">—</span>

  const pad = 3
  const min = Math.min(...data)
  const max = Math.max(...data)
  const range = max - min || 1
  const step = (width - pad * 2) / (data.length - 1)
  const pts = data.map((v, i) => [pad + i * step, height - pad - ((v - min) / range) * (height - pad * 2)])

  const last = data[data.length - 1]
  const first = data[0]
  const tone = last > first ? 'up' : last < first ? 'down' : 'ref'
  const line = pts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ')
  const [lx, ly] = pts[pts.length - 1]

  return (
    <svg width={width} height={height} className={`sparkline tone-${tone}`} aria-hidden="true">
      {fill && (
        <>
          <defs>
            <linearGradient id={gid} x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" stopColor="currentColor" stopOpacity="0.28" />
              <stop offset="100%" stopColor="currentColor" stopOpacity="0" />
            </linearGradient>
          </defs>
          <polygon points={`${pad},${height} ${line} ${lx},${height}`} fill={`url(#${gid})`} />
        </>
      )}
      <polyline points={line} fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={lx} cy={ly} r="2.5" fill="currentColor" />
    </svg>
  )
}
