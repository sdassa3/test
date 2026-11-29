import { useState } from 'react'
import { MEALS, diaryFor, isToday, macroSplit, totalsOf, dayKey, addDays } from '../lib/store.js'

const round = (n) => Math.round(n)

// "Today" / "Yesterday" / "Mon, 24 Nov"
export function dayLabel(key) {
  if (key === dayKey()) return 'Today'
  if (key === addDays(dayKey(), -1)) return 'Yesterday'
  const [y, m, d] = key.split('-').map(Number)
  return new Date(y, m - 1, d).toLocaleDateString(undefined, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  })
}

function MacroBar({ totals }) {
  const split = macroSplit(totals)
  if (split.protein + split.carbs + split.fat === 0) return null
  return (
    <div className="macro-bar" title={`Protein ${split.protein}% · Carbs ${split.carbs}% · Fat ${split.fat}%`}>
      <span className="mb-p" style={{ width: `${split.protein}%` }} />
      <span className="mb-c" style={{ width: `${split.carbs}%` }} />
      <span className="mb-f" style={{ width: `${split.fat}%` }} />
    </div>
  )
}

function MacroPct({ totals }) {
  const split = macroSplit(totals)
  if (split.protein + split.carbs + split.fat === 0) return null
  return (
    <div className="macro-pct">
      <span className="pct p">P {split.protein}%</span>
      <span className="pct c">C {split.carbs}%</span>
      <span className="pct f">F {split.fat}%</span>
    </div>
  )
}

export default function Diary({ db, day, onDayChange, onRemove, onMove, onAddToSlot, goal }) {
  const slots = diaryFor(db, day)
  const dayTotals = totalsOf(slots.flatMap((s) => s.entries))
  const [openSlot, setOpenSlot] = useState(null)
  const pct = goal > 0 ? Math.min(100, (dayTotals.kcal / goal) * 100) : 0
  const over = dayTotals.kcal > goal

  return (
    <section className="diary">
      <div className="diary-nav">
        <button
          className="nav-arrow"
          onClick={() => onDayChange(addDays(day, -1))}
          title="Previous day"
        >
          ‹
        </button>
        <div className="diary-title">
          <h2>{dayLabel(day)}</h2>
          <span>{day}</span>
        </div>
        <button
          className="nav-arrow"
          onClick={() => onDayChange(addDays(day, 1))}
          disabled={isToday(day)}
          title="Next day"
        >
          ›
        </button>
      </div>

      <div className="diary-total">
        <div className="dt-top">
          <div className="dt-kcal">
            <strong className={over ? 'over' : ''}>{dayTotals.kcal}</strong>
            <span> / {goal} kcal</span>
          </div>
          <div className="dt-left">
            {over ? (
              <span className="over-tag">+{dayTotals.kcal - goal} over</span>
            ) : (
              <span className="left-tag">{goal - dayTotals.kcal} left</span>
            )}
          </div>
        </div>
        <div className="dt-bar">
          <div className={`dt-fill ${over ? 'over' : ''}`} style={{ width: `${pct}%` }} />
        </div>
        <MacroPct totals={dayTotals} />
        <MacroBar totals={dayTotals} />
      </div>

      <div className="meal-list">
        {slots.map((slot) => (
          <div key={slot.id} className={`meal ${slot.entries.length ? 'has-items' : ''}`}>
            <div className="meal-head">
              <span className="meal-icon">{slot.icon}</span>
              <div className="meal-name">
                <strong>{slot.label}</strong>
                <em>{slot.entries.length ? `${slot.entries.length} item${slot.entries.length > 1 ? 's' : ''}` : slot.hint}</em>
              </div>
              <span className="meal-kcal">
                {slot.totals.kcal > 0 ? `${slot.totals.kcal} kcal` : '—'}
              </span>
              <button
                className="meal-add"
                onClick={() => onAddToSlot(slot.id)}
                title={`Add to ${slot.label}`}
              >
                ＋
              </button>
            </div>

            {slot.entries.length > 0 && (
              <>
                <MacroBar totals={slot.totals} />
                <ul className="meal-items">
                  {slot.entries.map((e) => (
                    <li key={e.id}>
                      <button
                        className="mi-slot"
                        title="Move to another meal"
                        onClick={() => setOpenSlot(openSlot === e.id ? null : e.id)}
                      >
                        {slot.icon}
                      </button>
                      <div className="mi-body">
                        <span className="mi-name">{e.items}</span>
                        <span className="mi-macros">
                          {new Date(e.ts).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                          {' · '}P {e.totals.protein}g · C {e.totals.carbs}g · F {e.totals.fat}g
                        </span>
                      </div>
                      <strong className="mi-kcal">{e.totals.kcal}</strong>
                      <button className="mi-del" onClick={() => onRemove(e.id)} title="Remove">
                        ✕
                      </button>

                      {openSlot === e.id && (
                        <div className="slot-picker">
                          {MEALS.filter((m) => m.id !== slot.id).map((m) => (
                            <button
                              key={m.id}
                              onClick={() => {
                                onMove(e.id, m.id)
                                setOpenSlot(null)
                              }}
                            >
                              {m.icon} {m.label}
                            </button>
                          ))}
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
        ))}
      </div>
    </section>
  )
}
