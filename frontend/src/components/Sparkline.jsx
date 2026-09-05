import React from 'react'

export default function Sparkline({ data, width = 120, height = 32 }) {
  if (!data || data.length < 2) return <span className="sparkline-empty">—</span>

  const min = Math.min(...data)
  const max = Math.max(...data)
  const range = max - min || 1
  const step = width / (data.length - 1)

  const points = data.map((v, i) => {
    const x = i * step
    const y = height - 3 - ((v - min) / range) * (height - 6)
    return `${x},${y}`
  })

  const last = data[data.length - 1]
  const first = data[0]
  const color = last > first ? '#16a34a' : last < first ? '#dc2626' : '#eab308'

  return (
    <svg width={width} height={height} className="sparkline">
      <polyline
        points={points.join(' ')}
        fill="none"
        stroke={color}
        strokeWidth="2"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
      <circle
        cx={width - step * 0}
        cy={height - 3 - ((last - min) / range) * (height - 6)}
        r="2.5"
        fill={color}
      />
    </svg>
  )
}