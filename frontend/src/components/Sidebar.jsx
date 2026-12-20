import React, { useMemo, useState } from 'react'

function Item({ b, active, onSelect }) {
  return (
    <button
      className={`sidebar-item${active ? ' active' : ''}`}
      onClick={() => onSelect(b.id)}
      aria-current={active ? 'page' : undefined}
      title={b.name}
    >
      <span className="sidebar-item-name">{b.name}</span>
      <span className="sidebar-count">{b.symbol_count}</span>
    </button>
  )
}

export default function Sidebar({ baskets, selectedId, onSelect, open, onClose, loading }) {
  const [q, setQ] = useState('')

  const { index, industries } = useMemo(() => {
    const needle = q.trim().toLowerCase()
    const match = (b) => !needle || b.name.toLowerCase().includes(needle)
    return {
      index: baskets.filter((b) => b.kind === 'index' && match(b)),
      industries: baskets.filter((b) => b.kind === 'industry' && match(b)),
    }
  }, [baskets, q])

  return (
    <>
      <div className={`sidebar-backdrop${open ? ' visible' : ''}`} onClick={onClose} />
      <aside className={`sidebar${open ? ' open' : ''}`} aria-label="Danh sách rổ">
        <div className="sidebar-header">
          <div className="brand">
            <span className="brand-mark" aria-hidden="true">▲</span>
            <div>
              <div className="brand-name">VN Stock</div>
              <div className="brand-sub">Bảng điểm kỹ thuật</div>
            </div>
          </div>
          <button className="icon-btn sidebar-close" onClick={onClose} aria-label="Đóng menu">
            ×
          </button>
        </div>

        <input
          className="input sidebar-search"
          type="search"
          placeholder="Lọc rổ / ngành…"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />

        <nav className="sidebar-list">
          {loading && baskets.length === 0 && (
            <div className="sidebar-skeleton">
              {Array.from({ length: 8 }).map((_, i) => (
                <span key={i} className="skeleton" />
              ))}
            </div>
          )}
          {!loading && baskets.length === 0 && <div className="sidebar-empty">Chưa có rổ nào.</div>}

          {index.length > 0 && <div className="sidebar-group-label">Chỉ số</div>}
          {index.map((b) => (
            <Item key={b.id} b={b} active={b.id === selectedId} onSelect={onSelect} />
          ))}

          {industries.length > 0 && <div className="sidebar-group-label">Ngành · ICB cấp 2</div>}
          {industries.map((b) => (
            <Item key={b.id} b={b} active={b.id === selectedId} onSelect={onSelect} />
          ))}

          {q && index.length + industries.length === 0 && (
            <div className="sidebar-empty">Không có rổ khớp “{q}”.</div>
          )}
        </nav>

        <div className="sidebar-foot">
          Dữ liệu: vnstock · cập nhật 07:30 các ngày trong tuần.
          <br />
          Chỉ mang tính tham khảo, không phải khuyến nghị đầu tư.
        </div>
      </aside>
    </>
  )
}
