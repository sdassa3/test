import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { prepareImage, scanLabel, scanPhotos, scanText } from './lib/api.js'
import Diary from './components/Diary.jsx'
import DiaryCharts from './components/DiaryCharts.jsx'
import ContributionGrid from './components/ContributionGrid.jsx'
import Settings from './components/Settings.jsx'
import {
  MEALS,
  addEntry,
  clearDay,
  dayKey,
  entriesFor,
  history,
  loadAll,
  mealMeta,
  moveEntry,
  removeEntry,
  slotForNow,
  summary,
  totalsOf,
} from './lib/store.js'

const round = (n) => Math.round(n)
const one = (n) => Math.round(n * 10) / 10

// Daily targets — editable in the settings panel.
const DEFAULT_GOALS = { kcal: 2000, protein: 100, carbs: 250, fat: 65 }
const DEFAULT_THRESHOLDS = { low: 0.5, mid: 0.8 }

function loadGoals() {
  try {
    const raw = localStorage.getItem('nutriscan-goals')
    if (raw) return { ...DEFAULT_GOALS, ...JSON.parse(raw) }
  } catch {
    /* private mode */
  }
  return DEFAULT_GOALS
}

function loadThresholds() {
  try {
    const raw = localStorage.getItem('nutriscan-thresholds')
    if (raw) return { ...DEFAULT_THRESHOLDS, ...JSON.parse(raw) }
  } catch {
    /* private mode */
  }
  return DEFAULT_THRESHOLDS
}

function loadMode() {
  try {
    return localStorage.getItem('nutriscan-hitmode') || 'kcal'
  } catch {
    return 'kcal'
  }
}

function exportCsv(db) {
  const rows = [['date', 'meal', 'time', 'items', 'kcal', 'protein_g', 'carbs_g', 'fat_g']]
  for (const day of Object.keys(db).sort()) {
    for (const e of db[day]) {
      rows.push([
        day,
        mealMeta(e.slot || 'snacks').label,
        new Date(e.ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        `"${String(e.items).replace(/"/g, '""')}"`,
        e.totals.kcal,
        e.totals.protein,
        e.totals.carbs,
        e.totals.fat,
      ])
    }
  }
  return rows.map((r) => r.join(',')).join('\n')
}

function Ring({ value, goal, color, label, unit }) {
  const pct = goal > 0 ? Math.min(1, value / goal) : 0
  const R = 34
  const C = 2 * Math.PI * R
  return (
    <div className="ring-wrap">
      <svg viewBox="0 0 80 80" className="ring">
        <circle cx="40" cy="40" r={R} className="ring-track" />
        <circle
          cx="40"
          cy="40"
          r={R}
          className="ring-fill"
          stroke={color}
          strokeDasharray={C}
          strokeDashoffset={C * (1 - pct)}
        />
      </svg>
      <div className="ring-mid">
        <strong>{round(value)}</strong>
        <span>
          / {goal}
          {unit}
        </span>
      </div>
      <p className="ring-label">{label}</p>
    </div>
  )
}

export default function App() {
  const [tab, setTab] = useState('photo') // photo | text | label
  const [shots, setShots] = useState([]) // { id, dataUrl }
  const [busy, setBusy] = useState(false)
  const [stage, setStage] = useState('') // scanning | reconciling
  const [error, setError] = useState(null)
  const [result, setResult] = useState(null)
  const [label, setLabel] = useState(null)
  const [text, setText] = useState('')
  const [log, setLog] = useState(loadAll)
  const [goals, setGoals] = useState(loadGoals)
  const [thresholds, setThresholds] = useState(loadThresholds)
  const [hitMode, setHitMode] = useState(loadMode)
  const [showHistory, setShowHistory] = useState(false)
  const [dragOver, setDragOver] = useState(false)
  const [targetSlot, setTargetSlot] = useState(() => slotForNow())
  const [viewDay, setViewDay] = useState(() => dayKey())
  const fileRef = useRef(null)

  const today = dayKey()
  const todayEntries = useMemo(() => entriesFor(log, viewDay), [log, viewDay])
  const hist = useMemo(() => history(log, 60), [log])
  const stats = useMemo(() => summary(log), [log])

  useEffect(() => {
    try {
      localStorage.setItem('nutriscan-goals', JSON.stringify(goals))
    } catch {
      /* ignore */
    }
  }, [goals])

  useEffect(() => {
    try {
      localStorage.setItem('nutriscan-thresholds', JSON.stringify(thresholds))
    } catch {
      /* ignore */
    }
  }, [thresholds])

  useEffect(() => {
    try {
      localStorage.setItem('nutriscan-hitmode', hitMode)
    } catch {
      /* ignore */
    }
  }, [hitMode])

  const eaten = useMemo(() => totalsOf(todayEntries), [todayEntries])

  const reset = () => {
    setResult(null)
    setLabel(null)
    setError(null)
    setShots([])
    setText('')
    setStage('')
  }

  // Each added photo is prepared and appended; scanning runs once ≥1 shot exists
  // and the user presses Scan (multiple shots trigger the consensus pass).
  const addShot = useCallback(async (file) => {
    if (!file) return
    if (!file.type.startsWith('image/')) {
      setError('That is not an image file')
      return
    }
    setError(null)
    try {
      const dataUrl = await prepareImage(file, 1280, 0.85)
      setShots((s) => (s.length >= 3 ? s : [...s, { id: Date.now() + Math.random(), dataUrl }]))
    } catch (e) {
      setError(e.message)
    }
  }, [])

  const runScan = useCallback(async () => {
    if (!shots.length) return
    setBusy(true)
    setError(null)
    setResult(null)
    setStage('scanning')
    try {
      // Give the UI a beat to paint the "reconciling" stage on multi-shot runs.
      if (shots.length > 1) setTimeout(() => setStage('reconciling'), 4200)
      const data = await scanPhotos(shots.map((s) => s.dataUrl))
      setResult(data)
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy(false)
      setStage('')
    }
  }, [shots])

  const runLabel = useCallback(async (file) => {
    setBusy(true)
    setError(null)
    setLabel(null)
    setStage('scanning')
    try {
      const dataUrl = await prepareImage(file, 1600, 0.9)
      setShots([{ id: Date.now(), dataUrl }])
      const data = await scanLabel(dataUrl)
      setLabel(data)
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy(false)
      setStage('')
    }
  }, [])

  const handleFile = (file) => {
    if (!file) return
    if (tab === 'label') runLabel(file)
    else addShot(file)
  }

  // Drag & drop anywhere on the page, except while typing.
  useEffect(() => {
    const over = (e) => {
      e.preventDefault()
      setDragOver(true)
    }
    const leave = (e) => {
      if (e.relatedTarget === null) setDragOver(false)
    }
    const drop = (e) => {
      e.preventDefault()
      setDragOver(false)
      const f = e.dataTransfer?.files?.[0]
      if (f) handleFile(f)
    }
    window.addEventListener('dragover', over)
    window.addEventListener('dragleave', leave)
    window.addEventListener('drop', drop)
    return () => {
      window.removeEventListener('dragover', over)
      window.removeEventListener('dragleave', leave)
      window.removeEventListener('drop', drop)
    }
  })

  const runText = async () => {
    if (!text.trim()) return
    setBusy(true)
    setError(null)
    setResult(null)
    try {
      const data = await scanText(text.trim())
      setResult(data)
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }

  const editFood = (i, field, value) => {
    setResult((r) => {
      if (!r) return r
      const foods = r.foods.map((f, idx) => {
        if (idx !== i) return f
        const next = { ...f, [field]: field === 'name' ? value : Math.max(0, Number(value) || 0) }
        return next
      })
      const totals = foods.reduce(
        (a, f) => ({
          kcal: a.kcal + (f.kcal || 0),
          protein: a.protein + (f.protein || 0),
          carbs: a.carbs + (f.carbs || 0),
          fat: a.fat + (f.fat || 0),
        }),
        { kcal: 0, protein: 0, carbs: 0, fat: 0 },
      )
      return {
        ...r,
        foods,
        totals: {
          kcal: round(totals.kcal),
          protein: one(totals.protein),
          carbs: one(totals.carbs),
          fat: one(totals.fat),
        },
      }
    })
  }

  const removeFood = (i) => {
    setResult((r) => {
      if (!r) return r
      const foods = r.foods.filter((_, idx) => idx !== i)
      const totals = foods.reduce(
        (a, f) => ({
          kcal: a.kcal + (f.kcal || 0),
          protein: a.protein + (f.protein || 0),
          carbs: a.carbs + (f.carbs || 0),
          fat: a.fat + (f.fat || 0),
        }),
        { kcal: 0, protein: 0, carbs: 0, fat: 0 },
      )
      return {
        ...r,
        foods,
        totals: {
          kcal: round(totals.kcal),
          protein: one(totals.protein),
          carbs: one(totals.carbs),
          fat: one(totals.fat),
        },
      }
    })
  }

  const addToLog = () => {
    if (!result?.foods?.length) return
    setLog((db) =>
      addEntry(
        db,
        {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          ts: Date.now(),
          items: result.foods.map((f) => f.name).join(', '),
          totals: result.totals,
          slot: targetSlot,
          shot: result.shots || 0,
        },
        viewDay,
      ),
    )
    reset()
  }

  const undo = (id) => setLog((db) => removeEntry(db, id, viewDay))
  const clearToday = () => setLog((db) => clearDay(db, viewDay))
  const moveTo = (id, slot) => setLog((db) => moveEntry(db, id, slot, viewDay))

  // Tapping ＋ on a diary slot sets where the next scan lands.
  const addToSlot = (slot) => {
    setTargetSlot(slot)
    setResult(null)
    setLabel(null)
    setShots([])
    setText('')
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const downloadCsv = () => {
    const csv = exportCsv(log)
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `nutriscan-${today}.csv`
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 4000)
  }

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <span className="brand-icon">🥗</span>
          <div>
            <h1>NutriScan</h1>
            <p className="tagline">Photo → calories, protein &amp; carbs</p>
          </div>
        </div>
        <Settings
          goals={goals}
          setGoals={setGoals}
          mode={hitMode}
          setMode={setHitMode}
          thresholds={thresholds}
          setThresholds={setThresholds}
        />
      </header>

      <section className="rings">
        <Ring value={eaten.kcal} goal={goals.kcal} color="#f97316" label="Calories" unit="" />
        <Ring value={eaten.protein} goal={goals.protein} color="#22c55e" label="Protein" unit="g" />
        <Ring value={eaten.carbs} goal={goals.carbs} color="#38bdf8" label="Carbs" unit="g" />
        <Ring value={eaten.fat} goal={goals.fat} color="#a855f7" label="Fat" unit="g" />
      </section>

      <div className="mode-tabs">
        <button className={`tab ${tab === 'photo' ? 'active' : ''}`} onClick={() => { setTab('photo'); reset() }}>
          📷 Scan food
        </button>
        <button className={`tab ${tab === 'text' ? 'active' : ''}`} onClick={() => { setTab('text'); reset() }}>
          ✏️ Type it
        </button>
        <button className={`tab ${tab === 'label' ? 'active' : ''}`} onClick={() => { setTab('label'); reset() }}>
          🏷 Label
        </button>
      </div>

      {tab !== 'text' && !result && !label && (
        <>
          <section
            className={`dropzone ${dragOver ? 'over' : ''} ${shots.length ? 'has-shots' : ''}`}
            onClick={() => !busy && fileRef.current?.click()}
          >
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              capture="environment"
              hidden
              onChange={(e) => {
                handleFile(e.target.files?.[0])
                e.target.value = ''
              }}
            />
            <div className="dz-icon">
              {busy ? '🔍' : dragOver ? '📥' : tab === 'label' ? '🏷' : shots.length ? '➕' : '📷'}
            </div>
            <p className="dz-main">
              {busy
                ? stage === 'reconciling'
                  ? 'Cross-checking shots…'
                  : 'Analysing…'
                : dragOver
                  ? 'Drop the photo'
                  : tab === 'label'
                    ? 'Snap the nutrition label'
                    : shots.length
                      ? 'Add another angle'
                      : 'Snap your plate'}
            </p>
            <p className="dz-sub">
              {tab === 'label'
                ? 'Flat, readable, good light — we read per-100 g values'
                : shots.length
                  ? 'Up to 3 shots of the same plate — more angles means higher accuracy'
                  : 'Point at the food. Then add a second and third angle for the most accurate result.'}
            </p>
          </section>

          {tab === 'photo' && shots.length > 0 && (
            <section className="shot-strip">
              {shots.map((s, i) => (
                <div key={s.id} className="shot">
                  <img src={s.dataUrl} alt={`shot ${i + 1}`} />
                  <span className="shot-num">{i + 1}</span>
                  {!busy && (
                    <button
                      className="shot-del"
                      onClick={() => setShots((all) => all.filter((x) => x.id !== s.id))}
                      title="Remove"
                    >
                      ✕
                    </button>
                  )}
                </div>
              ))}
              {shots.length < 3 && !busy && (
                <button className="shot-add" onClick={() => fileRef.current?.click()}>
                  <span>＋</span>
                  <em>Angle {shots.length + 1}</em>
                </button>
              )}
            </section>
          )}

          {tab === 'photo' && shots.length > 0 && !busy && (
            <button className="btn primary wide" onClick={runScan}>
              🔍 Scan {shots.length > 1 ? `${shots.length} shots` : 'this plate'}
            </button>
          )}
        </>
      )}

      {tab === 'text' && !result && (
        <section className="text-panel">
          <textarea
            rows={4}
            placeholder="e.g. nasi lemak with fried chicken and a teh tarik"
            value={text}
            onChange={(e) => setText(e.target.value)}
            maxLength={500}
          />
          <button className="btn primary" onClick={runText} disabled={busy || !text.trim()}>
            {busy ? 'Calculating…' : 'Calculate macros'}
          </button>
          <div className="examples">
            {['nasi lemak + fried chicken', '2 roti canai and teh tarik', 'grilled chicken 200g with rice'].map(
              (ex) => (
                <button key={ex} className="chip" onClick={() => setText(ex)}>
                  {ex}
                </button>
              ),
            )}
          </div>
        </section>
      )}

      {busy && shots.length > 0 && (
        <section className="scanning">
          <img src={shots[0].dataUrl} alt="meal" />
          <div className="scan-line" />
          <p>
            {tab === 'label'
              ? 'Reading the label…'
              : stage === 'reconciling'
                ? `Cross-checking ${shots.length} shots for consensus…`
                : `Identifying food${shots.length > 1 ? ` (${shots.length} shots)` : ''}…`}
          </p>
        </section>
      )}

      {error && (
        <section className="err-card">
          <p>⚠️ {error}</p>
          <button className="btn" onClick={reset}>
            Try again
          </button>
        </section>
      )}

      {label && (
        <section className="result">
          <div className="result-head">
            <h2>{label.productName || 'Nutrition label'}</h2>
            <button className="btn" onClick={reset}>
              ✕
            </button>
          </div>
          <p className="label-note">Per 100 g</p>
          <div className="macro-grid">
            <div className="macro kcal">
              <strong>{label.per100.kcal}</strong>
              <span>kcal</span>
            </div>
            <div className="macro p">
              <strong>{label.per100.protein}</strong>
              <span>protein g</span>
            </div>
            <div className="macro c">
              <strong>{label.per100.carbs}</strong>
              <span>carbs g</span>
            </div>
            <div className="macro f">
              <strong>{label.per100.fat}</strong>
              <span>fat g</span>
            </div>
          </div>
          <div className="portion-row">
            <label>
              Your portion (g)
              <input
                type="number"
                min="1"
                defaultValue={100}
                onChange={(e) => {
                  const g = Math.max(1, +e.target.value || 100)
                  const s = g / 100
                  setLabel((l) => ({
                    ...l,
                    per100: l.per100,
                    portion: {
                      grams: g,
                      kcal: Math.round(l.per100.kcal * s),
                      protein: one(l.per100.protein * s),
                      carbs: one(l.per100.carbs * s),
                      fat: one(l.per100.fat * s),
                    },
                  }))
                }}
              />
            </label>
            {label.portion && (
              <div className="portion-out">
                <strong>{label.portion.kcal} kcal</strong>
                <span>
                  P {label.portion.protein}g · C {label.portion.carbs}g · F {label.portion.fat}g
                </span>
              </div>
            )}
          </div>
          {label.portion && (
            <button
              className="btn primary wide"
              onClick={() => {
                const p = label.portion
                setLog((db) =>
                  addEntry(
                    db,
                    {
                      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
                      ts: Date.now(),
                      items: `${label.productName || 'Label'} ${p.grams}g`,
                      totals: { kcal: p.kcal, protein: p.protein, carbs: p.carbs, fat: p.fat },
                      shot: 1,
                    },
                    today,
                  ),
                )
                reset()
              }}
            >
              ＋ Add to today
            </button>
          )}
        </section>
      )}

      {result && (
        <section className="result">
          <div className="result-head">
            <h2>
              {result.foods.length} item{result.foods.length > 1 ? 's' : ''} found
            </h2>
            <button className="btn" onClick={reset}>
              ✕
            </button>
          </div>

          {(result.shots > 0 || result.agreement) && (
            <div className="accuracy-bar">
              {result.shots > 0 && (
                <span className="acc-chip">
                  📸 {result.shots} shot{result.shots > 1 ? 's' : ''}
                </span>
              )}
              {result.agreement && (
                <span
                  className={`acc-chip ${result.agreement === 'unanimous' ? 'good' : result.agreement === 'single' ? 'plain' : 'warn'}`}
                >
                  {result.agreement === 'unanimous'
                    ? '✓ all readings agree'
                    : result.agreement === 'single'
                      ? 'single reading'
                      : '⚠ readings differ'}
                </span>
              )}
              {result.reference && (
                <span className="acc-chip plain" title="What the model measured against">
                  📏 {String(result.reference).slice(0, 40)}
                </span>
              )}
            </div>
          )}

          {shots.length > 0 && (
            <img className="result-thumb" src={shots[0].dataUrl} alt="meal" />
          )}

          <div className="macro-grid">
            <div className="macro kcal">
              <strong>{result.totals.kcal}</strong>
              <span>kcal</span>
            </div>
            <div className="macro p">
              <strong>{result.totals.protein}</strong>
              <span>protein g</span>
            </div>
            <div className="macro c">
              <strong>{result.totals.carbs}</strong>
              <span>carbs g</span>
            </div>
            <div className="macro f">
              <strong>{result.totals.fat}</strong>
              <span>fat g</span>
            </div>
          </div>

          <ul className="food-list">
            {result.foods.map((f, i) => (
              <li key={`${f.name}-${i}`} className="food-row">
                <div className="food-main">
                  <input
                    className="food-name"
                    value={f.name}
                    onChange={(e) => editFood(i, 'name', e.target.value)}
                  />
                  <span className={`conf ${f.confidence}`}>{f.confidence}</span>
                  {f.agreement && f.agreement !== 'single' && (
                    <span className={`conf ${f.agreement === 'unanimous' ? 'agree' : 'mixed'}`}>
                      {f.agreement === 'unanimous' ? '✓✓' : '✓'}
                    </span>
                  )}
                </div>
                <div className="food-nums">
                  <label>
                    <input
                      type="number"
                      min="0"
                      value={f.grams}
                      onChange={(e) => editFood(i, 'grams', e.target.value)}
                    />
                    g
                  </label>
                  <label>
                    <input
                      type="number"
                      min="0"
                      value={f.kcal}
                      onChange={(e) => editFood(i, 'kcal', e.target.value)}
                    />
                    kcal
                  </label>
                  <label>
                    <input
                      type="number"
                      min="0"
                      step="0.1"
                      value={f.protein}
                      onChange={(e) => editFood(i, 'protein', e.target.value)}
                    />
                    P
                  </label>
                  <label>
                    <input
                      type="number"
                      min="0"
                      step="0.1"
                      value={f.carbs}
                      onChange={(e) => editFood(i, 'carbs', e.target.value)}
                    />
                    C
                  </label>
                  <label>
                    <input
                      type="number"
                      min="0"
                      step="0.1"
                      value={f.fat}
                      onChange={(e) => editFood(i, 'fat', e.target.value)}
                    />
                    F
                  </label>
                  <button className="del" onClick={() => removeFood(i)} title="Remove">
                    ✕
                  </button>
                </div>
              </li>
            ))}
          </ul>

          {result.note && <p className="note">ℹ️ {result.note}</p>}

          <div className="slot-pick">
            <span className="slot-pick-label">Add to</span>
            <div className="slot-pick-btns">
              {MEALS.map((m) => (
                <button
                  key={m.id}
                  className={`slot-btn ${targetSlot === m.id ? 'active' : ''}`}
                  onClick={() => setTargetSlot(m.id)}
                >
                  {m.icon} {m.label}
                </button>
              ))}
            </div>
          </div>

          <button className="btn primary wide" onClick={addToLog}>
            ＋ Add {result.totals.kcal} kcal to {mealMeta(targetSlot).label}
          </button>
        </section>
      )}

      <ContributionGrid
        db={log}
        targets={goals}
        mode={hitMode}
        thresholds={thresholds}
        activeDay={viewDay}
        onPick={(day) => setViewDay(day)}
      />

      <Diary
        db={log}
        day={viewDay}
        goal={goals.kcal}
        onDayChange={setViewDay}
        onRemove={undo}
        onMove={moveTo}
        onAddToSlot={addToSlot}
      />

      <DiaryCharts db={log} day={viewDay} goal={goals.kcal} />

      {todayEntries.length > 0 && viewDay === today && (
        <div className="clear-day-wrap">
          <button className="btn small" onClick={clearToday}>
            Clear this day
          </button>
        </div>
      )}

      {hist.length > 0 && (
        <section className="history">
          <button className="hist-toggle" onClick={() => setShowHistory((s) => !s)}>
            <span>
              📅 History
              <em>
                {stats.daysLogged} day{stats.daysLogged > 1 ? 's' : ''} logged
                {stats.streak > 1 ? ` · ${stats.streak}-day streak 🔥` : ''}
              </em>
            </span>
            <span className="chev">{showHistory ? '▾' : '▸'}</span>
          </button>

          {showHistory && (
            <div className="hist-body">
              <div className="hist-stats">
                <div>
                  <strong>{stats.daysLogged}</strong>
                  <span>days</span>
                </div>
                <div>
                  <strong>{stats.avgKcal}</strong>
                  <span>avg kcal</span>
                </div>
                <div>
                  <strong>{stats.streak}</strong>
                  <span>streak</span>
                </div>
                <div>
                  <strong>{stats.totalEntries}</strong>
                  <span>meals</span>
                </div>
              </div>

              <div className="hist-actions">
                <button className="btn small" onClick={downloadCsv}>
                  ⬇ Export CSV
                </button>
              </div>

              <ul className="hist-list">
                {hist.map((d) => (
                  <li key={d.day}>
                    <div className="hist-day">
                      <strong>{dayLabel(d.day)}</strong>
                      <span>{d.day}</span>
                    </div>
                    <div className="hist-nums">
                      <strong className={d.totals.kcal > goals.kcal ? 'over' : ''}>
                        {d.totals.kcal} kcal
                      </strong>
                      <span>
                        P {d.totals.protein} · C {d.totals.carbs} · F {d.totals.fat}
                      </span>
                      <span className="hist-count">
                        {d.entries.length} meal{d.entries.length > 1 ? 's' : ''}
                      </span>
                    </div>
                    <div
                      className="hist-bar"
                      title={`${Math.round((d.totals.kcal / (goals.kcal || 1)) * 100)}% of goal`}
                    >
                      <div
                        className={d.totals.kcal > goals.kcal ? 'fill over' : 'fill'}
                        style={{
                          width: `${Math.min(100, (d.totals.kcal / (goals.kcal || 1)) * 100)}%`,
                        }}
                      />
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      )}

      <footer className="foot">
        <p>
          🍽 Estimates only — portions are inferred from photos, so real values vary. Not medical
          advice.
        </p>
        <p className="foot-sub">Photos are sent to the vision model for analysis and never stored.</p>
      </footer>
    </div>
  )
}
