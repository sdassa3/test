import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { loadCustomFoods, saveCustomFoods, searchFoods, toTotals } from './lib/foods.js'
import { prepareImage, scanPhotos, scanText } from './lib/api.js'
import {
  MEALS,
  addDays,
  addEntry,
  clearDay,
  dayKey,
  diaryFor,
  history,
  isToday,
  loadAll,
  mealMeta,
  moveEntry,
  removeEntry,
  slotForNow,
  summary,
  totalsOf,
} from './lib/store.js'
import { macroSplit } from './lib/store.js'
import ContributionGrid from './components/ContributionGrid.jsx'
import Settings from './components/Settings.jsx'
import DiaryCharts from './components/DiaryCharts.jsx'
import { shortcutTarget, useInstallPrompt } from './lib/pwa.js'

const GUIDE_IMG = '/image/guide.jpg'

const DEFAULT_GOALS = { kcal: 2000, protein: 100, carbs: 250, fat: 65 }
const DEFAULT_THRESHOLDS = { low: 0.5, mid: 0.8 }

function readLS(key, fallback) {
  try {
    const raw = localStorage.getItem(key)
    return raw ? { ...fallback, ...JSON.parse(raw) } : fallback
  } catch {
    return fallback
  }
}

function dayLabel(key) {
  if (key === dayKey()) return 'Today'
  if (key === addDays(dayKey(), -1)) return 'Yesterday'
  const [y, m, d] = key.split('-').map(Number)
  return new Date(y, m - 1, d).toLocaleDateString(undefined, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  })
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

export default function App() {
  const [view, setView] = useState(() => shortcutTarget() || 'diary') // diary | add | progress | settings
  const { canInstall, promptInstall } = useInstallPrompt()
  const [db, setDb] = useState(loadAll)
  const [viewDay, setViewDay] = useState(() => dayKey())
  const [goals, setGoals] = useState(() => readLS('nutriscan-goals', DEFAULT_GOALS))
  const [thresholds, setThresholds] = useState(() =>
    readLS('nutriscan-thresholds', DEFAULT_THRESHOLDS),
  )
  const [hitMode, setHitMode] = useState(() => {
    try {
      return localStorage.getItem('nutriscan-hitmode') || 'kcal'
    } catch {
      return 'kcal'
    }
  })
  const [customFoods, setCustomFoods] = useState(loadCustomFoods)

  // add-food flow
  const [addTab, setAddTab] = useState('search') // search | scan | quick
  const [query, setQuery] = useState('')
  const [picked, setPicked] = useState(null) // food being portioned
  const [grams, setGrams] = useState(100)
  const [targetSlot, setTargetSlot] = useState(() => slotForNow())
  const [shots, setShots] = useState([])
  const [busy, setBusy] = useState(false)
  const [scanResult, setScanResult] = useState(null)
  const [quickText, setQuickText] = useState('')
  const [error, setError] = useState(null)
  const [movingId, setMovingId] = useState(null)
  const fileRef = useRef(null)

  useEffect(() => {
    try {
      localStorage.setItem('nutriscan-goals', JSON.stringify(goals))
    } catch {}
  }, [goals])
  useEffect(() => {
    try {
      localStorage.setItem('nutriscan-thresholds', JSON.stringify(thresholds))
    } catch {}
  }, [thresholds])
  useEffect(() => {
    try {
      localStorage.setItem('nutriscan-hitmode', hitMode)
    } catch {}
  }, [hitMode])

  const entries = useMemo(() => db[viewDay] || [], [db, viewDay])
  const slots = useMemo(() => diaryFor(db, viewDay), [db, viewDay])
  const totals = useMemo(() => totalsOf(entries), [entries])
  const stats = useMemo(() => summary(db), [db])
  const hist = useMemo(() => history(db, 60), [db])
  const split = useMemo(() => macroSplit(totals), [totals])
  const results = useMemo(() => searchFoods(query, customFoods), [query, customFoods])

  const remaining = goals.kcal - totals.kcal

  const commit = (entry) => setDb((d) => addEntry(d, entry, viewDay))
  const remove = (id) => setDb((d) => removeEntry(d, id, viewDay))
  const move = (id, slot) => setDb((d) => moveEntry(d, id, slot, viewDay))

  // ---------- add flow ----------

  const openAdd = (slot) => {
    setTargetSlot(slot || slotForNow())
    setView('add')
    setAddTab('search')
    setQuery('')
    setPicked(null)
    setScanResult(null)
    setShots([])
    setQuickText('')
    setError(null)
  }

  const pickFood = (food) => {
    setPicked(food)
    setGrams(food.serving || 100)
  }

  const addPicked = () => {
    if (!picked) return
    const t = toTotals(picked, grams)
    commit({
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      ts: Date.now(),
      items: `${picked.name} (${grams}g)`,
      totals: t,
      slot: targetSlot,
      shot: 0,
    })
    backToDiary()
  }

  const addScanned = () => {
    if (!scanResult?.foods?.length) return
    commit({
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      ts: Date.now(),
      items: scanResult.foods.map((f) => f.name).join(', '),
      totals: scanResult.totals,
      slot: targetSlot,
      shot: scanResult.shots || 0,
    })
    backToDiary()
  }

  const runScan = useCallback(async () => {
    if (!shots.length) return
    setBusy(true)
    setError(null)
    try {
      const data = await scanPhotos(shots.map((s) => s.dataUrl))
      setScanResult(data)
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }, [shots])

  const runQuick = async () => {
    if (!quickText.trim()) return
    setBusy(true)
    setError(null)
    try {
      const data = await scanText(quickText.trim())
      setScanResult(data)
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }

  const addShot = async (file) => {
    if (!file?.type.startsWith('image/')) {
      setError('That is not an image file')
      return
    }
    try {
      const dataUrl = await prepareImage(file, 1280, 0.85)
      setShots((s) => (s.length >= 3 ? s : [...s, { id: Date.now() + Math.random(), dataUrl }]))
    } catch (e) {
      setError(e.message)
    }
  }

  const backToDiary = () => {
    setView('diary')
    setPicked(null)
    setScanResult(null)
    setShots([])
    setQuery('')
    setQuickText('')
    setError(null)
  }

  const saveCustom = () => {
    if (!picked) return
    const exists = customFoods.some((f) => f.name.toLowerCase() === picked.name.toLowerCase())
    if (exists) return
    const next = [...customFoods, { ...picked, cat: picked.cat || 'My Foods' }]
    setCustomFoods(next)
    saveCustomFoods(next)
  }

  const downloadCsv = () => {
    const blob = new Blob([exportCsv(db)], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `nutriscan-${dayKey()}.csv`
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 4000)
  }

  const pctOf = (v, g) => (g > 0 ? Math.min(100, (v / g) * 100) : 0)
  const pickedTotals = picked ? toTotals(picked, grams) : null

  // ================= DIARY =================
  if (view === 'diary') {
    return (
      <div className="app">
        <header className="mfp-top">
          <button className="nav-arrow" onClick={() => setViewDay(addDays(viewDay, -1))}>
            ‹
          </button>
          <div className="mfp-day">
            <h1>{dayLabel(viewDay)}</h1>
            <span>{viewDay}</span>
          </div>
          <button
            className="nav-arrow"
            onClick={() => setViewDay(addDays(viewDay, 1))}
            disabled={isToday(viewDay)}
          >
            ›
          </button>
        </header>

        <section className="kcal-hero">
          <div className="kh-nums">
            <div>
              <strong>{goals.kcal - totals.kcal < 0 ? 0 : goals.kcal - totals.kcal}</strong>
              <span>Remaining</span>
            </div>
            <div>
              <strong>{totals.kcal}</strong>
              <span>Food</span>
            </div>
            <div>
              <strong>{goals.kcal}</strong>
              <span>Goal</span>
            </div>
          </div>
          <div className="kh-bar">
            <div className="kh-fill" style={{ width: `${pctOf(totals.kcal, goals.kcal)}%` }} />
          </div>
          {remaining < 0 && <p className="kh-over">{Math.abs(remaining)} kcal over goal</p>}
        </section>

        <section className="macro-strip">
          {[
            ['Carbs', totals.carbs, goals.carbs, 'c', split.carbs],
            ['Protein', totals.protein, goals.protein, 'p', split.protein],
            ['Fat', totals.fat, goals.fat, 'f', split.fat],
          ].map(([label, val, goal, cls, share]) => (
            <div key={label} className={`ms ms-${cls}`}>
              <div className="ms-top">
                <span>{label}</span>
                <em>{Math.round(val)} / {goal}g</em>
              </div>
              <div className="ms-bar">
                <div className="ms-fill" style={{ width: `${pctOf(val, goal)}%` }} />
              </div>
              <span className="ms-share">{share}%</span>
            </div>
          ))}
        </section>

        <section className="meals">
          {slots.map((slot) => (
            <div key={slot.id} className="meal-block">
              <div className="mb-head">
                <span className="mb-icon">{slot.icon}</span>
                <strong>{slot.label}</strong>
                <span className="mb-kcal">{slot.totals.kcal}</span>
                <button className="mb-add" onClick={() => openAdd(slot.id)}>
                  ＋ Add Food
                </button>
              </div>
              {slot.entries.length === 0 ? (
                <p className="mb-empty">No food logged</p>
              ) : (
                <ul className="mb-list">
                  {slot.entries.map((e) => (
                    <li key={e.id}>
                      <button className="mb-bullet" onClick={() => setMovingId(movingId === e.id ? null : e.id)}>
                        ⋮
                      </button>
                      <div className="mb-item">
                        <span className="mb-name">{e.items}</span>
                        <span className="mb-macros">
                          {e.totals.kcal} kcal · P {e.totals.protein} C {e.totals.carbs} F {e.totals.fat}
                        </span>
                      </div>
                      <button className="mb-del" onClick={() => remove(e.id)}>
                        ✕
                      </button>
                      {movingId === e.id && (
                        <div className="move-menu">
                          {MEALS.filter((m) => m.id !== slot.id).map((m) => (
                            <button
                              key={m.id}
                              onClick={() => {
                                move(e.id, m.id)
                                setMovingId(null)
                              }}
                            >
                              {m.icon} Move to {m.label}
                            </button>
                          ))}
                          <button
                            className="danger"
                            onClick={() => {
                              remove(e.id)
                              setMovingId(null)
                            }}
                          >
                            🗑 Delete
                          </button>
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ))}
        </section>

        <BottomNav view={view} setView={setView} />
      </div>
    )
  }

  // ================= ADD FOOD =================
  if (view === 'add') {
    return (
      <div className="app">
        <header className="page-top">
          <button className="back" onClick={backToDiary}>
            ‹
          </button>
          <h1>Add Food</h1>
          <span className="slot-pill">{mealMeta(targetSlot).icon} {mealMeta(targetSlot).label}</span>
        </header>

        {!picked && !scanResult && (
          <>
            <div className="add-tabs">
              {[
                ['search', '🔍 Search'],
                ['scan', '📷 Photo'],
                ['quick', '✏️ Quick Add'],
              ].map(([id, label]) => (
                <button
                  key={id}
                  className={`atab ${addTab === id ? 'active' : ''}`}
                  onClick={() => setAddTab(id)}
                >
                  {label}
                </button>
              ))}
            </div>

            {addTab === 'search' && (
              <>
                <input
                  className="search-input"
                  type="search"
                  placeholder="Search 90+ foods…"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  autoFocus
                />
                <ul className="food-results">
                  {results.map((f, i) => (
                    <li key={`${f.name}-${i}`} onClick={() => pickFood(f)}>
                      <div className="fr-main">
                        <span className="fr-name">{f.name}</span>
                        <span className="fr-sub">
                          {f.custom && <em className="fr-tag">MINE</em>}
                          {f.cat} · {f.serving}{f.unit ? ` · per ${f.unit}` : ''}
                        </span>
                      </div>
                      <div className="fr-kcal">
                        <strong>{f.kcal}</strong>
                        <span>kcal/100g</span>
                      </div>
                    </li>
                  ))}
                  {!results.length && <p className="no-results">No food matches "{query}"</p>}
                </ul>
              </>
            )}

            {addTab === 'scan' && (
              <>
                <section
                  className="dropzone"
                  onClick={() => !busy && fileRef.current?.click()}
                >
                  <input
                    ref={fileRef}
                    type="file"
                    accept="image/*"
                    capture="environment"
                    hidden
                    onChange={(e) => {
                      addShot(e.target.files?.[0])
                      e.target.value = ''
                    }}
                  />
                  <div className="dz-icon">{busy ? '🔍' : shots.length ? '➕' : '📷'}</div>
                  <p className="dz-main">
                    {busy ? 'Analysing…' : shots.length ? 'Add another angle' : 'Snap your plate'}
                  </p>
                  <p className="dz-sub">Up to 3 shots — more angles, higher accuracy</p>
                </section>

                {shots.length > 0 && (
                  <div className="shot-strip">
                    {shots.map((s, i) => (
                      <div key={s.id} className="shot">
                        <img src={s.dataUrl} alt="" />
                        <span className="shot-num">{i + 1}</span>
                        {!busy && (
                          <button
                            className="shot-del"
                            onClick={() => setShots((all) => all.filter((x) => x.id !== s.id))}
                          >
                            ✕
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                {shots.length > 0 && !busy && (
                  <button className="btn primary wide" onClick={runScan}>
                    Scan {shots.length > 1 ? `${shots.length} shots` : 'photo'}
                  </button>
                )}
              </>
            )}

            {addTab === 'quick' && (
              <>
                <textarea
                  className="quick-input"
                  rows={4}
                  placeholder="Describe what you ate — e.g. nasi lemak with fried chicken and teh tarik"
                  value={quickText}
                  onChange={(e) => setQuickText(e.target.value)}
                  maxLength={500}
                />
                <button
                  className="btn primary wide"
                  onClick={runQuick}
                  disabled={busy || !quickText.trim()}
                >
                  {busy ? 'Calculating…' : 'Calculate'}
                </button>
              </>
            )}

            {error && <p className="err-inline">⚠️ {error}</p>}
          </>
        )}

        {picked && (
          <section className="portion-sheet">
            <h2>{picked.name}</h2>
            <p className="ps-sub">{picked.cat} · {picked.kcal} kcal per 100 g</p>

            <div className="portion-ctrl">
              <button onClick={() => setGrams((g) => Math.max(1, g - 10))}>−</button>
              <div>
                <input
                  type="number"
                  min="1"
                  value={grams}
                  onChange={(e) => setGrams(Math.max(1, +e.target.value || 1))}
                />
                <span>g</span>
              </div>
              <button onClick={() => setGrams((g) => g + 10)}>＋</button>
            </div>

            <div className="quick-portions">
              {[50, 100, picked.serving || 150, 200, 300].filter((v, i, a) => a.indexOf(v) === i).map((v) => (
                <button key={v} className={grams === v ? 'on' : ''} onClick={() => setGrams(v)}>
                  {v}g
                </button>
              ))}
            </div>

            {pickedTotals && (
              <div className="portion-macros">
                <div><strong>{pickedTotals.kcal}</strong><span>kcal</span></div>
                <div><strong>{pickedTotals.protein}</strong><span>protein</span></div>
                <div><strong>{pickedTotals.carbs}</strong><span>carbs</span></div>
                <div><strong>{pickedTotals.fat}</strong><span>fat</span></div>
              </div>
            )}

            <button className="btn primary wide" onClick={addPicked}>
              ＋ Add to {mealMeta(targetSlot).label}
            </button>
            <button className="btn wide" onClick={saveCustom}>
              ☆ Save to My Foods
            </button>
            <button className="btn link" onClick={() => setPicked(null)}>
              Back to search
            </button>
          </section>
        )}

        {scanResult && (
          <section className="portion-sheet">
            <h2>{scanResult.foods.length} item{scanResult.foods.length > 1 ? 's' : ''} found</h2>
            <div className="portion-macros">
              <div><strong>{scanResult.totals.kcal}</strong><span>kcal</span></div>
              <div><strong>{scanResult.totals.protein}</strong><span>protein</span></div>
              <div><strong>{scanResult.totals.carbs}</strong><span>carbs</span></div>
              <div><strong>{scanResult.totals.fat}</strong><span>fat</span></div>
            </div>
            <ul className="scan-items">
              {scanResult.foods.map((f, i) => (
                <li key={i}>
                  <span>{f.name}</span>
                  <em>{f.grams}g · {f.kcal} kcal</em>
                </li>
              ))}
            </ul>
            {scanResult.note && <p className="note">ℹ️ {scanResult.note}</p>}
            <button className="btn primary wide" onClick={addScanned}>
              ＋ Add to {mealMeta(targetSlot).label}
            </button>
            <button className="btn link" onClick={() => setScanResult(null)}>
              Cancel
            </button>
          </section>
        )}

        <BottomNav view={view} setView={setView} />
      </div>
    )
  }

  // ================= PROGRESS =================
  if (view === 'progress') {
    return (
      <div className="app">
        <header className="page-top">
          <h1>Progress</h1>
        </header>

        <section className="stat-row">
          <div><strong>{stats.daysLogged}</strong><span>days logged</span></div>
          <div><strong>{stats.streak}</strong><span>streak</span></div>
          <div><strong>{stats.avgKcal}</strong><span>avg kcal</span></div>
          <div><strong>{stats.totalEntries}</strong><span>meals</span></div>
        </section>

        <ContributionGrid
          db={db}
          targets={goals}
          mode={hitMode}
          thresholds={thresholds}
          activeDay={viewDay}
          onPick={(d) => {
            setViewDay(d)
            setView('diary')
          }}
        />

        <DiaryCharts db={db} day={viewDay} goal={goals.kcal} />

        <section className="hist-block">
          <div className="hb-head">
            <h2>Recent days</h2>
            <button className="btn small" onClick={downloadCsv}>⬇ CSV</button>
          </div>
          <ul>
            {hist.map((d) => (
              <li key={d.day} onClick={() => { setViewDay(d.day); setView('diary') }}>
                <div>
                  <strong>{dayLabel(d.day)}</strong>
                  <span>{d.day} · {d.entries.length} meals</span>
                </div>
                <em className={d.totals.kcal > goals.kcal ? 'over' : ''}>{d.totals.kcal} kcal</em>
              </li>
            ))}
            {!hist.length && <p className="no-results">Nothing logged yet</p>}
          </ul>
        </section>

        <BottomNav view={view} setView={setView} />
      </div>
    )
  }

  // ================= GUIDE =================
  if (view === 'guide') {
    return (
      <div className="app">
        <header className="page-top">
          <button className="back" onClick={() => setView('diary')}>‹</button>
          <h1>Guide</h1>
          <a className="btn small" href={GUIDE_IMG} download="nutriscan-guide.jpg">⬇ Save</a>
        </header>
        <img className="guide-img" src={GUIDE_IMG} alt="NutriScan guide" />
        <a className="btn primary wide" href={GUIDE_IMG} download="nutriscan-guide.jpg">
          ⬇ Download image
        </a>
        <BottomNav view={view} setView={setView} />
      </div>
    )
  }

  // ================= SETTINGS =================
  return (
    <div className="app">
      <header className="page-top">
        <h1>Settings</h1>
      </header>

      <Settings
        goals={goals}
        setGoals={setGoals}
        mode={hitMode}
        setMode={setHitMode}
        thresholds={thresholds}
        setThresholds={setThresholds}
      />

      <section className="hist-block">
        <div className="hb-head">
          <h2>My Foods</h2>
          <span className="cnt">{customFoods.length}</span>
        </div>
        {customFoods.length === 0 ? (
          <p className="no-results">Search a food, open it, then tap "Save to My Foods"</p>
        ) : (
          <ul>
            {customFoods.map((f, i) => (
              <li key={i}>
                <div>
                  <strong>{f.name}</strong>
                  <span>{f.kcal} kcal · P {f.p} C {f.c} F {f.f} per 100g</span>
                </div>
                <button
                  className="mb-del"
                  onClick={() => {
                    const next = customFoods.filter((_, idx) => idx !== i)
                    setCustomFoods(next)
                    saveCustomFoods(next)
                  }}
                >
                  ✕
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="hist-block">
        <div className="hb-head"><h2>App</h2></div>
        {canInstall ? (
          <>
            <p className="install-copy">
              Install NutriScan on this device — it opens full-screen, works offline, and keeps
              your diary on your phone.
            </p>
            <button className="btn primary wide" onClick={promptInstall}>
              ⬇ Install app
            </button>
          </>
        ) : (
          <p className="install-copy">
            Add to your home screen from the browser menu — Chrome: ⋮ → “Add to Home screen”.
            iPhone: Share → “Add to Home Screen”.
          </p>
        )}
      </section>

      <section className="hist-block">
        <div className="hb-head"><h2>Data</h2></div>
        <button className="btn wide" onClick={downloadCsv}>⬇ Export all data (CSV)</button>
        <button
          className="btn wide danger-outline"
          onClick={() => {
            setDb((d) => clearDay(d, viewDay))
          }}
        >
          🗑 Clear {dayLabel(viewDay)}
        </button>
      </section>

      <footer className="foot">
        <p>NutriScan — food diary with AI photo scanning.</p>
        <p className="foot-sub">Estimates only. Not medical advice.</p>
      </footer>

      <BottomNav view={view} setView={setView} />
    </div>
  )
}

function BottomNav({ view, setView }) {
  return (
    <nav className="bottom-nav">
      {[
        ['diary', '📔', 'Diary'],
        ['add', '➕', 'Add'],
        ['progress', '📊', 'Progress'],
        ['guide', '🖼', 'Guide'],
        ['settings', '⚙️', 'More'],
      ].map(([id, icon, label]) => (
        <button
          key={id}
          className={`bn-item ${view === id ? 'active' : ''} ${id === 'add' ? 'bn-add' : ''}`}
          onClick={() => {
            if (id === 'add') {
              setView('add')
            } else setView(id)
          }}
        >
          <span className="bn-icon">{icon}</span>
          <span className="bn-label">{label}</span>
        </button>
      ))}
    </nav>
  )
}
