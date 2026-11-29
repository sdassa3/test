// Dated food log, organised into diary meal slots.
// One bucket per LOCAL calendar date (not UTC) so a 11pm entry stays on the
// right day. Each day holds entries tagged with a meal slot.
//
// Shape:
//   { "2026-11-29": [ { id, ts, items, totals, slot, shot } ], … }

const KEY = 'nutriscan-log-v2'
const KEEP_DAYS = 400

export const MEALS = [
  { id: 'breakfast', label: 'Breakfast', icon: '🌅', hint: '6am – 11am' },
  { id: 'lunch', label: 'Lunch', icon: '☀️', hint: '11am – 4pm' },
  { id: 'dinner', label: 'Dinner', icon: '🌙', hint: '4pm – 10pm' },
  { id: 'snacks', label: 'Snacks', icon: '🍿', hint: 'any time' },
]

// Which slot a meal lands in, guessed from the clock.
export function slotForNow(d = new Date()) {
  const h = d.getHours()
  if (h >= 4 && h < 11) return 'breakfast'
  if (h >= 11 && h < 16) return 'lunch'
  if (h >= 16 && h < 22) return 'dinner'
  return 'snacks'
}

export function mealMeta(id) {
  return MEALS.find((m) => m.id === id) || MEALS[3]
}

// Local YYYY-MM-DD — toISOString() would shift the day for non-UTC users.
export function dayKey(d = new Date()) {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

export function addDays(key, delta) {
  const [y, m, d] = key.split('-').map(Number)
  const dt = new Date(y, m - 1, d)
  dt.setDate(dt.getDate() + delta)
  return dayKey(dt)
}

export function isToday(key) {
  return key === dayKey()
}

function prune(db) {
  const keys = Object.keys(db).sort()
  if (keys.length <= KEEP_DAYS) return db
  for (const k of keys.slice(0, keys.length - KEEP_DAYS)) delete db[k]
  return db
}

export function loadAll() {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) {
      const legacy = localStorage.getItem('nutriscan-log')
      if (legacy) {
        const list = JSON.parse(legacy)
        if (Array.isArray(list) && list.length) {
          const migrated = {
            [dayKey()]: list.map((e) => ({ ...e, slot: e.slot || 'snacks' })),
          }
          localStorage.setItem(KEY, JSON.stringify(migrated))
          localStorage.removeItem('nutriscan-log')
          return migrated
        }
      }
      return {}
    }
    const db = JSON.parse(raw)
    return db && typeof db === 'object' ? db : {}
  } catch {
    return {}
  }
}

export function saveAll(db) {
  try {
    localStorage.setItem(KEY, JSON.stringify(prune(db)))
    return true
  } catch {
    return false
  }
}

export function addEntry(db, entry, day = dayKey()) {
  const next = { ...db }
  const bucket = next[day] ? [...next[day]] : []
  bucket.unshift({ slot: 'snacks', ...entry })
  next[day] = bucket
  saveAll(next)
  return next
}

export function removeEntry(db, id, day = dayKey()) {
  const next = { ...db }
  next[day] = (next[day] || []).filter((e) => e.id !== id)
  if (!next[day].length) delete next[day]
  saveAll(next)
  return next
}

export function moveEntry(db, id, slot, day = dayKey()) {
  const next = { ...db }
  next[day] = (next[day] || []).map((e) => (e.id === id ? { ...e, slot } : e))
  saveAll(next)
  return next
}

export function clearDay(db, day = dayKey()) {
  const next = { ...db }
  delete next[day]
  saveAll(next)
  return next
}

export function entriesFor(db, day = dayKey()) {
  return db[day] || []
}

export function totalsOf(entries) {
  return entries.reduce(
    (a, e) => ({
      kcal: a.kcal + (e.totals?.kcal || 0),
      protein: +(a.protein + (e.totals?.protein || 0)).toFixed(1),
      carbs: +(a.carbs + (e.totals?.carbs || 0)).toFixed(1),
      fat: +(a.fat + (e.totals?.fat || 0)).toFixed(1),
    }),
    { kcal: 0, protein: 0, carbs: 0, fat: 0 },
  )
}

// Group a day's entries into the four slots, each with its own totals.
export function diaryFor(db, day = dayKey()) {
  const all = entriesFor(db, day)
  return MEALS.map((m) => {
    const entries = all.filter((e) => (e.slot || 'snacks') === m.id)
    return { ...m, entries, totals: totalsOf(entries) }
  })
}

// Share of calories coming from each macro. Uses 4/4/9 kcal per gram.
export function macroSplit(totals) {
  const pKcal = (totals.protein || 0) * 4
  const cKcal = (totals.carbs || 0) * 4
  const fKcal = (totals.fat || 0) * 9
  const sum = pKcal + cKcal + fKcal
  if (sum <= 0) return { protein: 0, carbs: 0, fat: 0 }
  return {
    protein: Math.round((pKcal / sum) * 100),
    carbs: Math.round((cKcal / sum) * 100),
    fat: Math.round((fKcal / sum) * 100),
  }
}

export function history(db, limit = 60) {
  return Object.keys(db)
    .filter((k) => db[k]?.length)
    .sort()
    .reverse()
    .slice(0, limit)
    .map((day) => ({ day, entries: db[day], totals: totalsOf(db[day]) }))
}

export function summary(db) {
  const days = history(db, KEEP_DAYS)
  if (!days.length) {
    return { daysLogged: 0, avgKcal: 0, streak: 0, best: null, worst: null, totalEntries: 0 }
  }
  const totalEntries = days.reduce((a, d) => a + d.entries.length, 0)
  const avgKcal = Math.round(days.reduce((a, d) => a + d.totals.kcal, 0) / days.length)

  let best = days[0]
  let worst = days[0]
  for (const d of days) {
    if (d.totals.kcal > best.totals.kcal) best = d
    if (d.totals.kcal < worst.totals.kcal) worst = d
  }

  let streak = 0
  const cursor = new Date()
  if (!db[dayKey(cursor)]) cursor.setDate(cursor.getDate() - 1)
  while (db[dayKey(cursor)]?.length) {
    streak++
    cursor.setDate(cursor.getDate() - 1)
  }

  return { daysLogged: days.length, avgKcal, streak, best, worst, totalEntries }
}
