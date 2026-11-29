import { useMemo, useState } from 'react'
import { addDays, dayKey, diaryFor, history, macroSplit, mealMeta, totalsOf } from '../lib/store.js'

const round = (n) => Math.round(n)

// Donut showing where the day's calories come from: protein / carbs / fat.
// Shares use 4/4/9 kcal per gram, so they sum to 100% of energy (not mass).
function MacroDonut({ totals, size = 168 }) {
  const split = macroSplit(totals)
  const sum = split.protein + split.carbs + split.fat
  const R = 54
  const C = 2 * Math.PI * R
  const stroke = 20

  const segments = [
    { key: 'p', pct: split.protein, color: 'var(--protein)', label: 'Protein' },
    { key: 'c', pct: split.carbs, color: 'var(--carbs)', label: 'Carbs' },
    { key: 'f', pct: split.fat, color: 'var(--fat)', label: 'Fat' },
  ]

  if (!sum) {
    return (
      <div className="donut-wrap" style={{ width: size, height: size }}>
        <svg viewBox="0 0 140 140" className="donut">
          <circle cx="70" cy="70" r={R} className="donut-track" strokeWidth={stroke} />
        </svg>
        <div className="donut-mid">
          <strong>—</strong>
          <span>no data</span>
        </div>
      </div>
    )
  }

  // Lay the arcs end to end around the ring, starting at 12 o'clock.
  let offset = 0
  const arcs = segments
    .filter((s) => s.pct > 0)
    .map((s) => {
      const len = (s.pct / 100) * C
      const arc = (
        <circle
          key={s.key}
          cx="70"
          cy="70"
          r={R}
          className="donut-arc"
          stroke={s.color}
          strokeWidth={stroke}
          strokeDasharray={`${len} ${C - len}`}
          strokeDashoffset={-offset}
        />
      )
      offset += len
      return arc
    })

  return (
    <div className="donut-wrap" style={{ width: size, height: size }}>
      <svg viewBox="0 0 140 140" className="donut">
        <circle cx="70" cy="70" r={R} className="donut-track" strokeWidth={stroke} />
        {arcs}
      </svg>
      <div className="donut-mid">
        <strong>{round(totals.kcal)}</strong>
        <span>kcal</span>
      </div>
      <div className="donut-legend">
        {segments.map((s) => (
          <span key={s.key} className={`dl dl-${s.key}`}>
            <i />
            {s.pct}%
          </span>
        ))}
      </div>
    </div>
  )
}

// Horizontal bars: how each meal slot contributes to the day's calories.
function SlotBars({ slots, totalKcal }) {
  const max = Math.max(...slots.map((s) => s.totals.kcal), 1)
  return (
    <div className="slot-bars">
      {slots.map((s) => {
        const share = totalKcal > 0 ? Math.round((s.totals.kcal / totalKcal) * 100) : 0
        return (
          <div key={s.id} className="sb-row">
            <span className="sb-icon">{s.icon}</span>
            <span className="sb-name">{s.label}</span>
            <div className="sb-track">
              <div
                className={`sb-fill ${s.totals.kcal === 0 ? 'empty' : ''}`}
                style={{ width: `${(s.totals.kcal / max) * 100}%` }}
              />
            </div>
            <span className="sb-val">
              {s.totals.kcal > 0 ? `${s.totals.kcal}` : '—'}
            </span>
            <span className="sb-share">{s.totals.kcal > 0 ? `${share}%` : ''}</span>
          </div>
        )
      })}
    </div>
  )
}

export default function DiaryCharts({ db, day, goal }) {
  const [view, setView] = useState('circle') // circle | table
  const slots = useMemo(() => diaryFor(db, day), [db, day])
  const dayTotals = useMemo(() => totalsOf(slots.flatMap((s) => s.entries)), [slots])

  // Last 7 days ending on the viewed day, oldest first for the table.
  const week = useMemo(() => {
    const out = []
    for (let i = 6; i >= 0; i--) {
      const d = addDays(day, -i)
      const entries = db[d] || []
      const sl = diaryFor(db, d)
      out.push({
        day: d,
        totals: totalsOf(entries),
        count: entries.length,
        meals: Object.fromEntries(sl.map((s) => [s.id, s.totals.kcal])),
      })
    }
    return out
  }, [db, day])

  const weekTotals = totalsOf(week.map((w) => ({ totals: w.totals })))
  const weekAvg = round(weekTotals.kcal / 7)
  const loggedDays = week.filter((w) => w.count > 0).length
  const bestDay = week.reduce((a, b) => (b.totals.kcal > 0 && b.totals.kcal <= goal ? b : a), null)

  return (
    <section className="charts">
      <div className="charts-head">
        <h2>Overview</h2>
        <div className="charts-toggle">
          <button
            className={`ct ${view === 'circle' ? 'active' : ''}`}
            onClick={() => setView('circle')}
            title="Circle view"
          >
            ◕ Circle
          </button>
          <button
            className={`ct ${view === 'table' ? 'active' : ''}`}
            onClick={() => setView('table')}
            title="Table view"
          >
            ▦ Table
          </button>
        </div>
      </div>

      {view === 'circle' ? (
        <>
          <div className="charts-circle">
            <MacroDonut totals={dayTotals} />
          </div>
          <SlotBars slots={slots} totalKcal={dayTotals.kcal} />
        </>
      ) : (
        <>
          <div className="table-scroll">
            <table className="dtable">
              <thead>
                <tr>
                  <th>Day</th>
                  <th>🌅</th>
                  <th>☀️</th>
                  <th>🌙</th>
                  <th>🍿</th>
                  <th>Total</th>
                  <th>P/C/F</th>
                </tr>
              </thead>
              <tbody>
                {week.map((w) => {
                  const split = macroSplit(w.totals)
                  const hasData = w.count > 0
                  const over = w.totals.kcal > goal
                  return (
                    <tr key={w.day} className={`${w.day === day ? 'cur' : ''} ${!hasData ? 'empty' : ''}`}>
                      <td className="dt-day">
                        {w.day === dayKey() ? 'Today' : dayLabelShort(w.day)}
                      </td>
                      {['breakfast', 'lunch', 'dinner', 'snacks'].map((m) => (
                        <td key={m} className="dt-num">
                          {w.meals[m] > 0 ? w.meals[m] : '·'}
                        </td>
                      ))}
                      <td className={`dt-num dt-total ${over ? 'over' : ''}`}>
                        {hasData ? w.totals.kcal : '—'}
                      </td>
                      <td className="dt-pcf">
                        {hasData ? `${split.protein}/${split.carbs}/${split.fat}` : '—'}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
              <tfoot>
                <tr>
                  <td>7-day</td>
                  <td colSpan="4" className="dt-foot-label">
                    avg {weekAvg} kcal · {loggedDays}/7 logged
                  </td>
                  <td className={`dt-num dt-total ${weekAvg > goal ? 'over' : ''}`}>{weekAvg}</td>
                  <td className="dt-pcf">avg</td>
                </tr>
              </tfoot>
            </table>
          </div>
          {bestDay && (
            <p className="charts-note">
              ✅ Best day: {bestDay.day === dayKey() ? 'Today' : dayLabelShort(bestDay.day)} at{' '}
              {bestDay.totals.kcal} kcal — under your {goal} target.
            </p>
          )}
        </>
      )}
    </section>
  )
}

function dayLabelShort(key) {
  const [y, m, d] = key.split('-').map(Number)
  return new Date(y, m - 1, d).toLocaleDateString(undefined, {
    weekday: 'short',
    day: 'numeric',
  })
}
