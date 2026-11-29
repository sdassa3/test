import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Player from './components/Player.jsx'
import { CHANNELS, GROUPS, RADIO, byId, live, official } from './lib/channels.js'

function ChannelLogo({ ch, size = 44 }) {
  const [failed, setFailed] = useState(false)
  return (
    <span
      className="ch-logo"
      style={{
        width: size,
        height: size,
        background: failed ? ch.color : 'transparent',
        fontSize: size * 0.28,
      }}
    >
      {failed ? (
        <span className="ch-logo-text">{ch.logoText}</span>
      ) : (
        <img src={ch.logo} alt={ch.name} onError={() => setFailed(true)} />
      )}
    </span>
  )
}

export default function App() {
  const [activeId, setActiveId] = useState(null)
  const [query, setQuery] = useState('')
  const [radioId, setRadioId] = useState(null)
  const audioRef = useRef(null)
  const active = activeId ? byId(activeId) : null

  // Filter channels by search (name, full name, tagline).
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return CHANNELS
    return CHANNELS.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.full.toLowerCase().includes(q) ||
        c.tagline.toLowerCase().includes(q) ||
        String(c.number).includes(q),
    )
  }, [query])

  const grouped = useMemo(
    () =>
      GROUPS.filter((g) => g.id !== 'radio')
        .map((g) => ({ ...g, items: filtered.filter((c) => c.group === g.id) }))
        .filter((g) => g.items.length),
    [filtered],
  )

  // Deep link support: #tv1 opens TV1 directly.
  useEffect(() => {
    const hash = window.location.hash.replace('#', '')
    if (hash && byId(hash)) setActiveId(hash)
  }, [])

  const tune = useCallback((ch) => {
    setActiveId(ch.id)
    window.history.replaceState(null, '', `#${ch.id}`)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }, [])

  const toggleRadio = (r) => {
    const audio = audioRef.current
    if (!audio) return
    if (radioId === r.id) {
      audio.pause()
      setRadioId(null)
      return
    }
    audio.src = r.url
    audio.play().catch(() => setRadioId(null))
    setRadioId(r.id)
  }

  return (
    <div className="app tv-app">
      <header className="tv-top">
        <div className="brand">
          <span className="brand-icon">📺</span>
          <div>
            <h1>TV Malaysia</h1>
            <p className="tagline">Siaran langsung — percuma, tanpa daftar</p>
          </div>
        </div>
        <div className="tv-stats">
          <span>{live.length} live</span>
          <span>·</span>
          <span>{CHANNELS.length} saluran</span>
        </div>
      </header>

      {active && (
        <section className="now-playing">
          <div className="np-head">
            <div className="np-info">
              <ChannelLogo ch={active} size={48} />
              <div>
                <h2>
                  {active.name} <span className="np-num">CH {active.number}</span>
                </h2>
                <p className="np-sub">{active.desc}</p>
              </div>
            </div>
            <button className="btn" onClick={() => setActiveId(null)}>
              ✕ Tutup
            </button>
          </div>

          {active.stream ? (
            <Player key={active.id} channel={active} onError={() => {}} />
          ) : (
            <div className="official-card">
              <div className="oc-icon">🔒</div>
              <div>
                <h3>{active.name} disiarkan oleh {active.officialName}</h3>
                <p>
                  Penyiarnya mengehadkan siaran ini kepada pemain rasmi mereka sahaja. Tonton
                  secara sah di laman rasmi:
                </p>
                <a
                  className="btn primary"
                  href={active.official}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  ▶ Buka {active.officialName} ↗
                </a>
              </div>
            </div>
          )}
        </section>
      )}

      {!active && (
        <>
          <div className="search-wrap">
            <input
              type="search"
              placeholder="🔍 Cari saluran… (TV1, TV3, Okey)"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>

          <button className="hero-play" onClick={() => tune(byId('tv1'))}>
            <span className="hp-icon">▶</span>
            <span>
              <strong>Tonton TV1 Live</strong>
              <em>Saluran perdana negara</em>
            </span>
          </button>

          {grouped.map((g) => (
            <section key={g.id} className="group">
              <div className="group-head">
                <h2>{g.label}</h2>
                <span className="group-blurb">{g.blurb}</span>
              </div>
              <div className="ch-grid">
                {g.items.map((ch) => (
                  <button
                    key={ch.id}
                    className={`ch-card ${ch.stream ? 'playable' : 'external'}`}
                    onClick={() => tune(ch)}
                  >
                    <ChannelLogo ch={ch} />
                    <div className="ch-meta">
                      <span className="ch-name">{ch.name}</span>
                      <span className="ch-tag">{ch.tagline}</span>
                    </div>
                    <span className="ch-badge">
                      {ch.stream ? (ch.id === activeId ? '▶' : 'LIVE') : '↗'}
                    </span>
                  </button>
                ))}
              </div>
            </section>
          ))}

          {filtered.length === 0 && (
            <p className="no-result">Tiada saluran sepadan dengan "{query}".</p>
          )}

          <section className="group">
            <div className="group-head">
              <h2>📻 Radio RTM</h2>
              <span className="group-blurb">Dengar langsung</span>
            </div>
            <div className="radio-grid">
              {RADIO.map((r) => (
                <button
                  key={r.id}
                  className={`radio-card ${radioId === r.id ? 'on' : ''}`}
                  onClick={() => toggleRadio(r)}
                >
                  <span className="radio-dot" style={{ background: r.color }} />
                  <span className="radio-name">{r.name}</span>
                  <span className="radio-state">{radioId === r.id ? '⏸' : '▶'}</span>
                </button>
              ))}
            </div>
            <audio ref={audioRef} preload="none" onEnded={() => setRadioId(null)} />
          </section>

          <footer className="foot">
            <p>
              📡 Siaran RTM dipancarkan terus dari pelayan rasmi RTM (CloudFront). Saluran Media
              Prima hanya boleh ditonton melalui pemain rasmi mereka — tiada siaran semula di sini.
            </p>
            <p className="foot-sub">
              Semua tanda dagangan milik penyiar masing-masing. Kami tidak menyimpan atau mengehos
              semula sebarang kandungan.
            </p>
          </footer>
        </>
      )}
    </div>
  )
}
