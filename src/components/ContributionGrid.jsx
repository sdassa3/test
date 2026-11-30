import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { dayKey } from '../lib/store.js'

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const DOW = ['S', 'M', 'T', 'W', 'T', 'F', 'S']

function keyOf(date) {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

// Colouring modes, all configurable from the settings panel:
//   kcal   — based on share of the calorie target
//   protein — based on share of the protein target
//   both   — green only when BOTH targets are met (the strict mode)
//
// Level 4 = target hit (bright green). Levels 1–3 ramp toward it. Level 0 = no
// meals. "Under target" always lands below green, never on it.
function levelFor({ kcal, protein, meals }, targets, mode, thresholds) {
  if (!meals) return 0
  const kcalPct = targets.kcal > 0 ? kcal / targets.kcal : 0
  const proPct = targets.protein > 0 ? protein / targets.protein : 0

  const hit =
    mode === 'protein'
      ? proPct >= 1
      : mode === 'both'
        ? kcalPct >= 1 && proPct >= 1
        : kcalPct >= 1

  if (hit) return 4

  // Below target: three shades driven by the strongest of the tracked metrics.
  const pct = mode === 'protein' ? proPct : mode === 'both' ? Math.min(kcalPct, proPct) : kcalPct
  if (pct < thresholds.low) return 1
  if (pct < thresholds.mid) return 2
  return 3
}

const LEVEL_LABEL = ['no meals', 'well under', 'under', 'close to target', 'target hit ✓']

export default function ContributionGrid({
  db,
  targets,
  mode = 'kcal',
  thresholds = { low: 0.5, mid: 0.8 },
  weeks = 1,
  onPick,
  activeDay,
}) {
  const [hover, setHover] = useState(null)
  const [range, setRange] = useState(weeks)
  const [weekPage, setWeekPage] = useState(null) // null = follow the latest week
  const [drag, setDrag] = useState({ x0: null, dx: 0, active: false })
  const touchRef = useRef({ x0: 0, y0: 0, locked: null })

  // Week strip mode: build calendar weeks (Sun–Sat) that the user can swipe
  // between. Index 0 is the current week; up to `maxBack` weeks of history.
  const { weekPages, weekIndex, weekLabel } = useMemo(() => {
    if (range !== 1) return { weekPages: [], weekIndex: 0, weekLabel: '' }

    const today = new Date()
    today.setHours(0, 0, 0, 0)
    const currentSunday = new Date(today)
    currentSunday.setDate(currentSunday.getDate() - currentSunday.getDay())

    const maxBack = 8
    const pages = []
    for (let w = maxBack; w >= 0; w--) {
      const sunday = new Date(currentSunday)
      sunday.setDate(sunday.getDate() - w * 7)
      const days = []
      for (let i = 0; i < 7; i++) {
        const d = new Date(sunday)
        d.setDate(d.getDate() + i)
        const key = keyOf(d)
        const entries = db[key] || []
        const kcal = entries.reduce((a, e) => a + (e.totals?.kcal || 0), 0)
        const protein = entries.reduce((a, e) => a + (e.totals?.protein || 0), 0)
        days.push({
          key,
          date: new Date(d),
          kcal,
          protein,
          level: levelFor({ kcal, protein, meals: entries.length }, targets, mode, thresholds),
          isToday: key === dayKey(),
          future: d > today,
        })
      }
      const fmt = (dt) => dt.toLocaleDateString(undefined, { day: 'numeric', month: 'short' })
      const first = days[0].date
      const last = days[6].date
      // Show the month once when the week sits inside it, twice when it straddles.
      const sameMonth =
        first.getMonth() === last.getMonth() && first.getFullYear() === last.getFullYear()
      const label = sameMonth
        ? `${first.getDate()} – ${last.getDate()} ${last.toLocaleDateString(undefined, { month: 'short' })}`
        : `${fmt(first)} – ${fmt(last)}`
      pages.push({
        days,
        label: w === 0 ? 'This week' : label,
      })
    }
    return { weekPages: pages, weekIndex: pages.length - 1, weekLabel: pages[pages.length - 1].label }
  }, [db, targets, mode, thresholds, range])

  const { columns, monthLabels, totals, days } = useMemo(() => {
    const today = new Date()
    today.setHours(0, 0, 0, 0)

    const start = new Date(today)
    if (range === 1) {
      // Exactly the last 7 days, ending today — not a calendar week with
      // leading days from the previous one.
      start.setDate(start.getDate() - 6)
    } else {
      start.setDate(start.getDate() - (range * 7 - 1))
      start.setDate(start.getDate() - start.getDay())
    }

    const cols = []
    const labels = []
    const flat = []
    let run = 0
    let bestStreak = 0
    let logged = 0
    let hitCount = 0
    let lastMonth = -1

    const cursor = new Date(start)
    let week = []
    let weekIndex = 0

    while (cursor <= today) {
      const key = keyOf(cursor)
      const entries = db[key] || []
      const kcal = entries.reduce((a, e) => a + (e.totals?.kcal || 0), 0)
      const protein = entries.reduce((a, e) => a + (e.totals?.protein || 0), 0)
      const meals = entries.length

      const level = levelFor({ kcal, protein, meals }, targets, mode, thresholds)

      if (meals) {
        logged++
        if (level === 4) hitCount++
        run++
        if (run > bestStreak) bestStreak = run
      } else if (cursor < today) {
        run = 0
      }

      const m = cursor.getMonth()
      if (m !== lastMonth && cursor.getDay() === 0) {
        labels.push({ index: weekIndex, label: MONTHS[m] })
        lastMonth = m
      } else if (lastMonth === -1) {
        lastMonth = m
      }

      const day = {
        key,
        date: new Date(cursor),
        kcal,
        protein,
        level,
        count: meals,
        isToday: key === dayKey(),
      }
      week.push(day)
      flat.push(day)

      if (cursor.getDay() === 6) {
        cols.push(week)
        week = []
        weekIndex++
      }
      cursor.setDate(cursor.getDate() + 1)
    }
    if (week.length) cols.push(week)

    const cur = new Date(today)
    if (!db[keyOf(cur)]?.length) cur.setDate(cur.getDate() - 1)
    let streak = 0
    while (db[keyOf(cur)]?.length) {
      streak++
      cur.setDate(cur.getDate() - 1)
    }

    return {
      columns: cols,
      monthLabels: labels,
      days: flat,
      totals: { logged, hitCount, streak, bestStreak },
    }
  }, [db, targets, mode, thresholds, range])

  const active = hover
  const columnCount = columns.length || 1
  // Up to two weeks reads far better as a horizontal strip of days than as a
  // grid one or two columns wide.
  const stripMode = range === 1
  const page = weekPage == null ? weekIndex : Math.min(weekPage, weekIndex)
  const d = active?.date

  const goWeek = useCallback(
    (delta) => {
      setWeekPage((p) => {
        const cur = p == null ? weekIndex : p
        const next = Math.max(0, Math.min(weekIndex, cur + delta))
        return next
      })
    },
    [weekIndex],
  )

  // Horizontal swipe: lock to X only when the gesture is clearly horizontal,
  // so vertical page scrolling still works.
  const onTouchStart = (e) => {
    if (!stripMode) return
    const t = e.touches[0]
    touchRef.current = { x0: t.clientX, y0: t.clientY, locked: null }
    setDrag({ x0: t.clientX, dx: 0, active: true })
  }
  const onTouchMove = (e) => {
    if (!stripMode || touchRef.current.x0 == null) return
    const t = e.touches[0]
    const dx = t.clientX - touchRef.current.x0
    const dy = t.clientY - touchRef.current.y0
    if (touchRef.current.locked === null && (Math.abs(dx) > 8 || Math.abs(dy) > 8)) {
      touchRef.current.locked = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y'
    }
    if (touchRef.current.locked === 'x') setDrag({ x0: touchRef.current.x0, dx, active: true })
  }
  const onTouchEnd = () => {
    if (!stripMode) return
    const { dx } = drag
    if (Math.abs(dx) > 45) goWeek(dx < 0 ? 1 : -1)
    setDrag({ x0: null, dx: 0, active: false })
    touchRef.current.x0 = null
  }

  const stripDays = weekPages[page]?.days || []

  // Cell size: fill the container when there's room, never below 11px so a
  // long range overflows into a horizontal scroller instead of shrinking.
  const scrollRef = useRef(null)
  const gridRef = useRef(null)
  const [cellSize, setCellSize] = useState(26)
  const [gridOffset, setGridOffset] = useState(18)
  const GAP = 4
  const GUTTER = 19 // day-of-week column + gap, scaled to the bigger cells

  useEffect(() => {
    const el = scrollRef.current
    if (!el) return
    const measure = () => {
      if (stripMode) {
        const avail = el.clientWidth - GAP * 6
        const size = Math.floor(avail / 7)
        setCellSize(Math.max(34, Math.min(84, size)))
        return
      }
      // Gutter (14px) + body gap (4px) come off the top; columns share what's
      // left evenly and stretch to fill the panel.
      const avail = el.clientWidth - 18 - GAP * (columnCount - 1)
      const size = Math.floor(avail / columnCount)
      setCellSize(Math.max(26, Math.min(96, size)))
      setGridOffset(18)
    }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [columnCount, stripMode, days.length, page])

  const dateStr = d
    ? d.toLocaleDateString(undefined, {
        weekday: 'short',
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      })
    : ''

  const kcalPct = active && targets.kcal > 0 ? Math.round((active.kcal / targets.kcal) * 100) : 0
  const proPct =
    active && targets.protein > 0 ? Math.round((active.protein / targets.protein) * 100) : 0

  return (
    <section className="contrib">
      <div className="contrib-head">
        <h2>Activity</h2>
        <div className="contrib-head-right">
          <span className="contrib-sub">
            {totals.hitCount} hit{totals.hitCount === 1 ? '' : 's'} · {totals.streak} streak
          </span>
          <div className="range-toggle">
            {[1, 4].map((w) => (
              <button
                key={w}
                className={`rt ${range === w ? 'active' : ''}`}
                onClick={() => setRange(w)}
              >
                {w === 1 ? '1w' : '1m'}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="contrib-scroll" ref={scrollRef}>
        <div
          className="contrib-inner"
          style={{ width: 'max-content', minWidth: '100%', '--cell-size': `${cellSize}px` }}
        >
          {stripMode ? (
            /* Swipeable week: one calendar week per page. */
            <div className="week-wrap">
              <div className="week-nav">
                <button
                  className="wn-arrow"
                  onClick={() => goWeek(-1)}
                  disabled={page === 0}
                  aria-label="Previous week"
                >
                  ‹
                </button>
                <span className="wn-label">{weekPages[page]?.label}</span>
                <button
                  className="wn-arrow"
                  onClick={() => goWeek(1)}
                  disabled={page === weekIndex}
                  aria-label="Next week"
                >
                  ›
                </button>
              </div>

              <div
                className="week-strip"
                onTouchStart={onTouchStart}
                onTouchMove={onTouchMove}
                onTouchEnd={onTouchEnd}
                style={{
                  transform: drag.active ? `translateX(${drag.dx * 0.5}px)` : 'none',
                  transition: drag.active ? 'none' : 'transform 0.22s ease',
                  opacity: drag.active ? Math.max(0.55, 1 - Math.abs(drag.dx) / 400) : 1,
                }}
              >
                {stripDays.map((day) => (
                  <div key={day.key} className="ws-day">
                    <button
                      className={`cell ws-cell l${day.future ? 'off' : day.level} ${
                        day.isToday ? 'today' : ''
                      } ${activeDay === day.key ? 'picked' : ''}`}
                      onMouseEnter={() => !day.future && setHover(day)}
                      onMouseLeave={() => setHover(null)}
                      onClick={() => !day.future && onPick?.(day.key)}
                      disabled={day.future}
                      aria-label={`${day.key}: ${day.kcal} kcal, ${day.protein}g protein`}
                      title={day.future ? 'Not yet' : `${day.key} — ${day.kcal} kcal`}
                    >
                      <span className="ws-kcal">{day.kcal > 0 ? day.kcal : ''}</span>
                    </button>
                    <span className={`ws-dow ${day.isToday ? 'now' : ''}`}>
                      {DOW[day.date.getDay()]}
                    </span>
                    <span className="ws-num">{day.date.getDate()}</span>
                  </div>
                ))}
              </div>

              <div className="week-dots">
                {weekPages.map((p, i) => (
                  <button
                    key={p.label + i}
                    className={`wd ${i === page ? 'on' : ''}`}
                    onClick={() => setWeekPage(i)}
                    aria-label={`Go to ${p.label}`}
                  />
                ))}
              </div>
            </div>
          ) : (
            <>
              <div className="contrib-months">
                {monthLabels.map((m) => (
                  <span
                    key={`${m.label}-${m.index}`}
                    style={{ left: `${gridOffset + m.index * (cellSize + GAP)}px` }}
                  >
                    {m.label}
                  </span>
                ))}
              </div>

              <div className="contrib-body">
                <div className="contrib-dow">
                  {DOW.map((d2, i) => (
                    <span key={i} className={i % 2 === 0 ? 'show' : ''}>
                      {d2}
                    </span>
                  ))}
                </div>

                <div className="contrib-grid" ref={gridRef}>
                  {columns.map((col, ci) => (
                    <div key={ci} className="contrib-col">
                      {Array.from({ length: 7 }).map((_, ri) => {
                        const cell = col[ri]
                        if (!cell) return <span key={ri} className="cell blank" />
                        return (
                          <button
                            key={cell.key}
                            className={`cell l${cell.level} ${cell.isToday ? 'today' : ''} ${
                              activeDay === cell.key ? 'picked' : ''
                            }`}
                            onMouseEnter={() => setHover(cell)}
                            onMouseLeave={() => setHover(null)}
                            onFocus={() => setHover(cell)}
                            onBlur={() => setHover(null)}
                            onClick={() => onPick?.(cell.key)}
                            aria-label={`${cell.key}: ${cell.kcal} kcal, ${cell.protein}g protein`}
                            title={`${cell.key} — ${cell.kcal} kcal`}
                          />
                        )
                      })}
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}
        </div>
      </div>

      <div className="contrib-foot">
        <div className="contrib-readout">
          {active ? (
            <>
              <strong className={active.level === 4 ? 'hit' : ''}>
                {active.kcal > 0 ? `${active.kcal} kcal` : 'no meals'}
                {active.protein > 0 ? ` · ${Math.round(active.protein)}g P` : ''}
              </strong>
              <span>
                {dateStr} · {LEVEL_LABEL[active.level]}
                {active.count > 0 && ` · ${kcalPct}% kcal / ${proPct}% protein`}
              </span>
            </>
          ) : (
            <span className="hint">Tap a square to open that day</span>
          )}
        </div>

        <div className="contrib-scale" title="Green means the target was hit">
          <span>miss</span>
          {[0, 1, 2, 3, 4].map((l) => (
            <i key={l} className={`cell l${l}`} />
          ))}
          <span>hit</span>
        </div>
      </div>

      <div className="contrib-stats">
        <div>
          <strong>{totals.streak}</strong>
          <span>current streak</span>
        </div>
        <div>
          <strong>{totals.bestStreak}</strong>
          <span>longest</span>
        </div>
        <div>
          <strong>{totals.logged}</strong>
          <span>days logged</span>
        </div>
        <div>
          <strong className="hit-stat">{totals.hitCount}</strong>
          <span>target hits</span>
        </div>
      </div>
    </section>
  )
}
