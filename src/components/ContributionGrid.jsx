import { useMemo, useState } from 'react'
import { dayKey } from '../lib/store.js'

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const DOW = ['S', 'M', 'T', 'W', 'T', 'F', 'S']

// Parse a YYYY-MM-DD key into a local Date at midnight.
function parseKey(key) {
  const [y, m, d] = key.split('-').map(Number)
  return new Date(y, m - 1, d)
}

function keyOf(date) {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

// Five intensity buckets, like GitHub: no log, then quartiles of goal progress.
function levelFor(kcal, goal) {
  if (!kcal || kcal <= 0) return 0
  if (goal <= 0) return 2
  const ratio = kcal / goal
  if (ratio < 0.5) return 1
  if (ratio < 0.8) return 2
  if (ratio < 1.0) return 3
  return 4 // met or exceeded the daily target
}

const LEVEL_LABEL = ['no meals', 'under 50%', '50–80%', '80–100%', 'target met']

export default function ContributionGrid({ db, goal, weeks = 26, onPick, activeDay }) {
  const [hover, setHover] = useState(null)

  const { columns, monthLabels, totals } = useMemo(() => {
    const today = new Date()
    today.setHours(0, 0, 0, 0)

    // Start on the Sunday of the week that contains (today - weeks*7 + 1).
    const start = new Date(today)
    start.setDate(start.getDate() - (weeks * 7 - 1))
    start.setDate(start.getDate() - start.getDay())

    const cols = []
    const labels = []
    let streak = 0
    let bestStreak = 0
    let run = 0
    let logged = 0
    let totalKcal = 0
    let lastMonth = -1

    const cursor = new Date(start)
    let week = []
    let weekIndex = 0

    while (cursor <= today) {
      const key = keyOf(cursor)
      const entries = db[key] || []
      const kcal = entries.reduce((a, e) => a + (e.totals?.kcal || 0), 0)
      const level = levelFor(kcal, goal)

      if (entries.length) {
        logged++
        totalKcal += kcal
        run++
        if (run > bestStreak) bestStreak = run
      } else if (cursor < today) {
        // A gap before today breaks the streak (today may simply not be logged yet).
        run = 0
      }

      // Month label at the first column whose Sunday starts a new month.
      const m = cursor.getMonth()
      if (m !== lastMonth && cursor.getDay() === 0) {
        labels.push({ index: weekIndex, label: MONTHS[m] })
        lastMonth = m
      } else if (lastMonth === -1) {
        lastMonth = m
      }

      week.push({
        key,
        date: new Date(cursor),
        kcal,
        level,
        count: entries.length,
        isToday: key === dayKey(),
        future: false,
      })

      if (cursor.getDay() === 6) {
        cols.push(week)
        week = []
        weekIndex++
      }
      cursor.setDate(cursor.getDate() + 1)
    }
    if (week.length) cols.push(week)

    // Current streak counting back from today (or yesterday if today is empty).
    const cur = new Date(today)
    if (!db[keyOf(cur)]?.length) cur.setDate(cur.getDate() - 1)
    while (db[keyOf(cur)]?.length) {
      streak++
      cur.setDate(cur.getDate() - 1)
    }

    return {
      columns: cols,
      monthLabels: labels,
      totals: { logged, totalKcal, streak, bestStreak },
    }
  }, [db, goal, weeks])

  const active = hover
  const d = active?.date
  const dateStr = d
    ? d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })
    : ''

  return (
    <section className="contrib">
      <div className="contrib-head">
        <h2>Activity</h2>
        <span className="contrib-sub">
          {totals.logged} day{totals.logged === 1 ? '' : 's'} logged · {totals.streak} streak
        </span>
      </div>

      <div className="contrib-scroll">
        <div className="contrib-inner">
          <div className="contrib-months">
            {monthLabels.map((m) => (
              <span key={`${m.label}-${m.index}`} style={{ gridColumnStart: m.index + 1 }}>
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
                        aria-label={`${cell.key}: ${cell.kcal} kcal`}
                        title={`${cell.key} — ${cell.kcal} kcal`}
                      />
                    )
                  })}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      <div className="contrib-foot">
        <div className="contrib-readout">
          {active ? (
            <>
              <strong>{active.kcal > 0 ? `${active.kcal} kcal` : 'no meals'}</strong>
              <span>
                {dateStr} · {LEVEL_LABEL[active.level]}
              </span>
            </>
          ) : (
            <span className="hint">Tap a square to open that day</span>
          )}
        </div>

        <div className="contrib-scale" title="Intensity is the share of your daily goal">
          <span>less</span>
          {[0, 1, 2, 3, 4].map((l) => (
            <i key={l} className={`cell l${l}`} />
          ))}
          <span>more</span>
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
          <strong>{Math.round((totals.logged / (weeks * 7)) * 100)}%</strong>
          <span>consistency</span>
        </div>
      </div>
    </section>
  )
}
