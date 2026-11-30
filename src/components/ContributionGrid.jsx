import { useEffect, useMemo, useRef, useState } from 'react'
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
  const stripMode = range <= 2
  const d = active?.date

  // Cell size: fill the container when there's room, never below 11px so a
  // long range overflows into a horizontal scroller instead of shrinking.
  const scrollRef = useRef(null)
  const [cellSize, setCellSize] = useState(11)
  const GAP = 2
  const GUTTER = 15 // day-of-week column + gap

  useEffect(() => {
    const el = scrollRef.current
    if (!el) return
    const measure = () => {
      if (stripMode) {
        const avail = el.clientWidth - GAP * (days.length - 1)
        const size = Math.floor(avail / (days.length || 1))
        setCellSize(Math.max(24, Math.min(64, size)))
        return
      }
      const avail = el.clientWidth - GUTTER - GAP * (columnCount - 1)
      const size = Math.floor(avail / columnCount)
      setCellSize(Math.max(11, Math.min(20, size)))
    }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [columnCount, stripMode, days.length])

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
            {[1, 4, 12].map((w) => (
              <button
                key={w}
                className={`rt ${range === w ? 'active' : ''}`}
                onClick={() => setRange(w)}
              >
                {w === 1 ? '1w' : w === 4 ? '1m' : '3m'}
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
            /* One/two-week strip: a row of large day squares with weekday labels. */
            <div className="week-strip">
              {days.map((day) => (
                <div key={day.key} className="ws-day">
                  <button
                    className={`cell ws-cell l${day.level} ${day.isToday ? 'today' : ''} ${
                      activeDay === day.key ? 'picked' : ''
                    }`}
                    onMouseEnter={() => setHover(day)}
                    onMouseLeave={() => setHover(null)}
                    onClick={() => onPick?.(day.key)}
                    aria-label={`${day.key}: ${day.kcal} kcal, ${day.protein}g protein`}
                    title={`${day.key} — ${day.kcal} kcal`}
                  >
                    <span className="ws-kcal">{day.kcal > 0 ? day.kcal : ''}</span>
                  </button>
                  <span className={`ws-dow ${day.isToday ? 'now' : ''}`}>{DOW[day.date.getDay()]}</span>
                  <span className="ws-num">{day.date.getDate()}</span>
                </div>
              ))}
            </div>
          ) : (
            <>
              <div className="contrib-months">
                {monthLabels.map((m) => (
                  <span
                    key={`${m.label}-${m.index}`}
                    style={{ left: `${m.index * (cellSize + GAP)}px` }}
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

                <div className="contrib-grid">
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
