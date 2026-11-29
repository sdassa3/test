// Dated food log. One bucket per calendar day, keyed by the user's LOCAL date
// (not UTC) so "today" matches what the phone clock says at 11pm.
//
// Shape:
//   { "2026-11-29": [ { id, ts, items, totals, source } ], … }
//
// Kept in localStorage. Old days roll off after KEEP_DAYS so storage never
// grows without bound.

const KEY = 'nutriscan-log-v2'
const KEEP_DAYS = 400

// Local YYYY-MM-DD — toISOString() would shift the day for non-UTC users.
export function dayKey(d = new Date()) {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

function prune(db) {
  const keys = Object.keys(db).sort()
  if (keys.length <= KEEP_DAYS) return db
  const drop = keys.slice(0, keys.length - KEEP_DAYS)
  for (const k of drop) delete db[k]
  return db
}

export function loadAll() {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) {
      // Migrate the old flat list if it's still around.
      const legacy = localStorage.getItem('nutriscan-log')
      if (legacy) {
        const list = JSON.parse(legacy)
        if (Array.isArray(list) && list.length) {
          const migrated = { [dayKey()]: list }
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
  bucket.unshift(entry)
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

// Newest-first list of days that have entries, capped for display.
export function history(db, limit = 60) {
  return Object.keys(db)
    .filter((k) => db[k]?.length)
    .sort()
    .reverse()
    .slice(0, limit)
    .map((day) => ({ day, entries: db[day], totals: totalsOf(db[day]) }))
}

// Rolling averages + streak, used by the History view header.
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

  // Consecutive days ending today (or yesterday if today isn't logged yet).
  let streak = 0
  const cursor = new Date()
  if (!db[dayKey(cursor)]) cursor.setDate(cursor.getDate() - 1)
  while (db[dayKey(cursor)]?.length) {
    streak++
    cursor.setDate(cursor.getDate() - 1)
  }

  return { daysLogged: days.length, avgKcal, streak, best, worst, totalEntries }
}
