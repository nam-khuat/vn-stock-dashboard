export default function Sidebar({ baskets, selectedId, onSelect, open, onClose }) {
  const index = baskets.filter((b) => b.kind === 'index')
  const industries = baskets.filter((b) => b.kind === 'industry')

  return (
    <>
      <div
        className={`sidebar-backdrop${open ? ' visible' : ''}`}
        onClick={onClose}
      />
      <aside className={`sidebar${open ? ' open' : ''}`}>
        <div className="sidebar-header">
          <span className="sidebar-title-text">VN Stock Dashboard</span>
          <button className="sidebar-close" onClick={onClose} aria-label="Đóng menu">
            ×
          </button>
        </div>
        {baskets.length === 0 && <div className="sidebar-empty">Đang tải rổ...</div>}
        <div className="sidebar-group-label">Chỉ số</div>
        {index.map((b) => (
          <button
            key={b.id}
            className={`sidebar-item${b.id === selectedId ? ' active' : ''}`}
            onClick={() => {
              onSelect(b.id)
              onClose()
            }}
          >
            <span>{b.name}</span>
            <span className="sidebar-count">{b.symbol_count}</span>
          </button>
        ))}
        <div className="sidebar-group-label">Ngành</div>
        {industries.map((b) => (
          <button
            key={b.id}
            className={`sidebar-item${b.id === selectedId ? ' active' : ''}`}
            onClick={() => {
              onSelect(b.id)
              onClose()
            }}
          >
            <span className="sidebar-item-name">{b.name}</span>
            <span className="sidebar-count">{b.symbol_count}</span>
          </button>
        ))}
      </aside>
    </>
  )
}