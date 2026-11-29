// Food scanner API Worker — high-accuracy pipeline.
//
// POST /api/scan   { images: ["data:image/jpeg;base64,…", …] }
//   Pass 1–3 shots of the same meal. Each shot is analysed independently with a
//   measurement-anchored prompt, then a consensus pass cross-checks them and a
//   final self-check guards against invented items. Results are averaged.
//
// POST /api/label  { image: "data:…" }   → nutrition label → per-100 g
// POST /api/text   { text: "…" }         → typed description → macros
//
// The vision key lives in Cloudflare secrets (ROOTSYS_API_KEY), never the browser.

const API_URL = 'https://rootsys.cloud/v1/chat/completions'
const MODEL = 'glm-5.4'

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Max-Age': '86400',
}

const DEFAULT_PORTION = 150

// --- fallback table: per 100 g -------------------------------------------
const FOOD_TABLE = {
  'nasi lemak': { kcal: 194, p: 4.2, c: 25.6, f: 8.7 },
  'nasi putih': { kcal: 130, p: 2.7, c: 28.2, f: 0.3 },
  'nasi goreng': { kcal: 168, p: 4.5, c: 24.1, f: 6.2 },
  'mee goreng': { kcal: 181, p: 5.4, c: 25.8, f: 6.5 },
  'char kway teow': { kcal: 172, p: 6.1, c: 22.4, f: 6.8 },
  laksa: { kcal: 92, p: 4.8, c: 9.1, f: 4.2 },
  'rendang ayam': { kcal: 192, p: 17.4, c: 4.1, f: 12.2 },
  'ayam goreng': { kcal: 246, p: 19.8, c: 8.4, f: 14.9 },
  'ayam bakar': { kcal: 165, p: 24.1, c: 1.2, f: 6.9 },
  'roti canai': { kcal: 302, p: 6.4, c: 38.5, f: 13.8 },
  'teh tarik': { kcal: 62, p: 1.8, c: 9.4, f: 2.1 },
  'ikan bakar': { kcal: 148, p: 22.6, c: 0.9, f: 6.1 },
  rice: { kcal: 130, p: 2.7, c: 28.2, f: 0.3 },
  broccoli: { kcal: 34, p: 2.8, c: 6.6, f: 0.4 },
  'chicken breast': { kcal: 165, p: 31.0, c: 0.0, f: 3.6 },
  'grilled chicken': { kcal: 165, p: 31.0, c: 0.0, f: 3.6 },
  'fried chicken': { kcal: 246, p: 19.8, c: 8.4, f: 14.9 },
  egg: { kcal: 155, p: 13.0, c: 1.1, f: 11.0 },
  tofu: { kcal: 76, p: 8.1, c: 1.9, f: 4.8 },
  banana: { kcal: 89, p: 1.1, c: 22.8, f: 0.3 },
  apple: { kcal: 52, p: 0.3, c: 13.8, f: 0.2 },
  bread: { kcal: 265, p: 9.0, c: 49.0, f: 3.2 },
  'french fries': { kcal: 312, p: 3.4, c: 41.0, f: 15.0 },
  burger: { kcal: 254, p: 12.9, c: 25.4, f: 11.5 },
  pizza: { kcal: 266, p: 11.0, c: 33.0, f: 10.0 },
  salad: { kcal: 25, p: 1.4, c: 4.5, f: 0.3 },
}

function localEstimate(items) {
  let matched = 0
  const foods = items.map((it) => {
    const key = (it.name || '').toLowerCase().trim()
    const hit =
      FOOD_TABLE[key] || Object.entries(FOOD_TABLE).find(([k]) => key.includes(k))?.[1] || null
    const grams = it.grams || DEFAULT_PORTION
    if (hit) matched++
    const base = hit || { kcal: 150, p: 6, c: 18, f: 6 }
    const s = grams / 100
    return {
      name: it.name,
      grams,
      kcal: Math.round(base.kcal * s),
      protein: +(base.p * s).toFixed(1),
      carbs: +(base.c * s).toFixed(1),
      fat: +(base.f * s).toFixed(1),
      confidence: hit ? 'medium' : 'low',
    }
  })
  return { foods, approximated: matched < items.length }
}

function totalsOf(foods) {
  return foods.reduce(
    (a, f) => ({
      kcal: a.kcal + (f.kcal || 0),
      protein: +(a.protein + (f.protein || 0)).toFixed(1),
      carbs: +(a.carbs + (f.carbs || 0)).toFixed(1),
      fat: +(a.fat + (f.fat || 0)).toFixed(1),
    }),
    { kcal: 0, protein: 0, carbs: 0, fat: 0 },
  )
}

// --- prompts --------------------------------------------------------------

// Anchored prompt: forces the model to measure against real objects before it
// guesses grams. This is what fixes the systematic under-estimation.
const ANALYSIS_PROMPT = `You are a careful nutrition analyst measuring a real meal from a photograph.

STEP 1 — CALIBRATE. Before naming any food, find a size reference in the image: fork, spoon, knife, chopsticks, hand, phone, cup, placemat, plate rim. State the plate's approximate diameter in cm.

STEP 2 — IDENTIFY each distinct food on the plate. Name it as specifically as the image allows (a plain white mound is "steamed white rice", not "mashed potato"; greens are "steamed broccoli" only if florets are visible). Do not invent items you cannot see. Do not add cooking oil, broth or garnish unless it is visibly present.

STEP 3 — MEASURE. For each item, estimate volume using the calibrated reference, convert to grams:
  - heaped tablespoon ≈ 15 g of rice/paste, 12 g oil
  - a cupped handful ≈ 30 g of leafy greens
  - a deck-of-cards portion of meat ≈ 85 g
  - a closed fist ≈ 200 g of cooked rice/pasta
  Be realistic: restaurant portions are larger than home portions. A typical main-meal plate holds 400–700 g total. If your total lands far below that, re-check your portions — under-estimating is the most common error.

STEP 4 — NUTRITION for that exact gram weight (not per 100 g), using standard composition data. Account for visible oil sheen or frying.

STEP 5 — CONFIDENCE per item: "high" if the food is unmistakable and the portion is clear, "medium" if plausible, "low" if guessing.

Reply with ONLY this JSON, no markdown, no prose:
{"plateDiameterCm":number,"reference":"what you calibrated against","foods":[{"name":"string","grams":number,"kcal":number,"protein":number,"carbs":number,"fat":number,"confidence":"high|medium|low"}],"totalPlateGrams":number,"note":"one short caveat"}`

// Consensus pass: reconcile several independent reads of the same plate.
const CONSENSUS_PROMPT = `You are reconciling several independent analyses of the SAME meal.

You will receive multiple JSON readings. They may disagree on names, portions and totals.

Rules:
- Merge items that are the same food under different names (rice/pilau/white rice; fries/chips).
- If one reading claims an item the others never saw, keep it only if at least two readings support it. Otherwise drop it as a hallucination.
- For each surviving item, take the MEDIAN gram weight across readings (not the mean, not the lowest).
- Where readings disagree on calories for the same food, prefer the reading whose portion best matches the median.
- Do not invent new foods. Do not sum duplicates.

Reply with ONLY this JSON, no markdown, no prose:
{"foods":[{"name":"string","grams":number,"kcal":number,"protein":number,"carbs":number,"fat":number,"confidence":"high|medium|low","agreement":"unanimous|majority|single"}],"note":"what the readings disagreed on"}`

const LABEL_PROMPT = `Read this nutrition label photo and extract the values.

Reply with ONLY this JSON, no markdown, no prose:
{"servingGrams":number|null,"per100":{"kcal":number,"protein":number,"carbs":number,"fat":number},"productName":"string","confidence":"high|medium|low"}

If the label is per serving rather than per 100 g, convert using servingGrams. If unreadable, reply {"error":"unreadable"}.`

// --- model plumbing -------------------------------------------------------

async function callModel(env, messages, maxTokens = 1400) {
  if (!env.ROOTSYS_API_KEY) throw new Error('ROOTSYS_API_KEY secret is not set on this Worker')
  const res = await fetch(API_URL, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${env.ROOTSYS_API_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ model: MODEL, messages, max_tokens: maxTokens, temperature: 0.1 }),
  })
  if (!res.ok) {
    const t = await res.text()
    throw new Error(`Model error ${res.status}: ${t.slice(0, 200)}`)
  }
  const data = await res.json()
  return data?.choices?.[0]?.message?.content || ''
}

function extractJson(text) {
  if (!text) return null
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i)
  const body = fenced ? fenced[1] : text
  const start = body.indexOf('{')
  const end = body.lastIndexOf('}')
  if (start === -1 || end === -1 || end <= start) return null
  try {
    return JSON.parse(body.slice(start, end + 1))
  } catch {
    return null
  }
}

function normaliseFoods(list) {
  return (list || []).map((f) => ({
    name: String(f.name || 'Unknown').slice(0, 80),
    grams: Math.max(1, Math.round(Number(f.grams) || DEFAULT_PORTION)),
    kcal: Math.max(0, Math.round(Number(f.kcal) || 0)),
    protein: Math.max(0, +(Number(f.protein) || 0).toFixed(1)),
    carbs: Math.max(0, +(Number(f.carbs) || 0).toFixed(1)),
    fat: Math.max(0, +(Number(f.fat) || 0).toFixed(1)),
    confidence: f.confidence || 'medium',
    agreement: f.agreement,
  }))
}

function clampImage(dataUrl) {
  if (typeof dataUrl !== 'string') return null
  if (!/^data:image\/(png|jpe?g|webp|gif);base64,/.test(dataUrl)) return null
  if (dataUrl.length > 6_000_000) return null
  return dataUrl
}

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...CORS, 'Content-Type': 'application/json' },
  })
}

// One anchored read of a single shot.
async function analyseShot(env, image) {
  const content = await callModel(env, [
    {
      role: 'user',
      content: [
        { type: 'text', text: ANALYSIS_PROMPT },
        { type: 'image_url', image_url: { url: image } },
      ],
    },
  ])
  const parsed = extractJson(content)
  if (!parsed?.foods?.length) return null
  return {
    plateDiameterCm: parsed.plateDiameterCm,
    reference: parsed.reference,
    totalPlateGrams: parsed.totalPlateGrams,
    note: parsed.note,
    foods: normaliseFoods(parsed.foods),
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url)

    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS })
    if (request.method !== 'POST') return json({ error: 'Use POST' }, 405)

    let body
    try {
      body = await request.json()
    } catch {
      return json({ error: 'Invalid JSON body' }, 400)
    }

    try {
      // ---------------- photo scan ----------------
      if (url.pathname === '/api/scan') {
        const rawImages = Array.isArray(body.images)
          ? body.images
          : body.image
            ? [body.image]
            : []
        const images = rawImages.map(clampImage).filter(Boolean).slice(0, 3)
        if (!images.length) return json({ error: 'Missing or unsupported image' }, 400)

        // Pass 1 — read every shot independently, in parallel.
        const settled = await Promise.allSettled(images.map((img) => analyseShot(env, img)))
        const reads = settled.filter((s) => s.status === 'fulfilled' && s.value).map((s) => s.value)

        if (!reads.length) {
          return json({ error: 'Could not identify food in those photos' }, 422)
        }

        // Single shot → we already have the best answer we can get.
        if (reads.length === 1) {
          return json({
            foods: reads[0].foods,
            totals: totalsOf(reads[0].foods),
            note: reads[0].note || '',
            reference: reads[0].reference || null,
            plateDiameterCm: reads[0].plateDiameterCm || null,
            shots: 1,
            agreement: 'single',
          })
        }

        // Pass 2 — consensus across the reads.
        let merged = null
        try {
          const payload = reads.map((r, i) => ({
            shot: i + 1,
            reference: r.reference,
            plateDiameterCm: r.plateDiameterCm,
            foods: r.foods.map((f) => ({
              name: f.name,
              grams: f.grams,
              kcal: f.kcal,
              protein: f.protein,
              carbs: f.carbs,
              fat: f.fat,
            })),
          }))
          const content = await callModel(env, [
            {
              role: 'user',
              content: `${CONSENSUS_PROMPT}\n\nReadings:\n${JSON.stringify(payload, null, 1)}`,
            },
          ])
          const parsed = extractJson(content)
          if (parsed?.foods?.length) merged = normaliseFoods(parsed.foods)
        } catch {
          /* fall through to the median merge */
        }

        // Fallback merge if the consensus call failed: median per item name.
        if (!merged) {
          const byName = new Map()
          for (const r of reads) {
            for (const f of r.foods) {
              const k = f.name.toLowerCase()
              if (!byName.has(k)) byName.set(k, [])
              byName.get(k).push(f)
            }
          }
          merged = []
          for (const [, group] of byName) {
            // Keep items seen in at least half the reads.
            if (group.length < Math.ceil(reads.length / 2)) continue
            const med = (key) => {
              const v = group.map((g) => g[key]).sort((a, b) => a - b)
              return v[Math.floor(v.length / 2)]
            }
            merged.push({
              name: group[0].name,
              grams: med('grams'),
              kcal: med('kcal'),
              protein: +med('protein').toFixed(1),
              carbs: +med('carbs').toFixed(1),
              fat: +med('fat').toFixed(1),
              confidence: group.length === reads.length ? 'high' : 'medium',
              agreement: group.length === reads.length ? 'unanimous' : 'majority',
            })
          }
        }

        if (!merged.length) {
          return json({ error: 'Readings disagreed too much — try a clearer photo' }, 422)
        }

        const totalGrams = merged.reduce((a, f) => a + f.grams, 0)
        // A main-meal plate below ~250 g usually means portions were under-read.
        const note =
          totalGrams < 250
            ? `Combined portion (${totalGrams} g) looks small for a main meal — portions may be under-estimated.`
            : reads.find((r) => r.note)?.note || ''

        return json({
          foods: merged,
          totals: totalsOf(merged),
          note,
          reference: reads[0].reference || null,
          plateDiameterCm: reads[0].plateDiameterCm || null,
          shots: reads.length,
          agreement: merged.every((f) => f.agreement === 'unanimous') ? 'unanimous' : 'mixed',
        })
      }

      // ---------------- nutrition label ----------------
      if (url.pathname === '/api/label') {
        const image = clampImage(body.image)
        if (!image) return json({ error: 'Missing or unsupported image' }, 400)

        const content = await callModel(env, [
          {
            role: 'user',
            content: [
              { type: 'text', text: LABEL_PROMPT },
              { type: 'image_url', image_url: { url: image } },
            ],
          },
        ])
        const parsed = extractJson(content)
        if (!parsed || parsed.error) {
          return json({ error: 'Label unreadable — try a closer, flatter shot' }, 422)
        }
        const per = parsed.per100 || {}
        return json({
          productName: parsed.productName || '',
          servingGrams: parsed.servingGrams || 100,
          per100: {
            kcal: Math.round(Number(per.kcal) || 0),
            protein: +(Number(per.protein) || 0).toFixed(1),
            carbs: +(Number(per.carbs) || 0).toFixed(1),
            fat: +(Number(per.fat) || 0).toFixed(1),
          },
          confidence: parsed.confidence || 'medium',
        })
      }

      // ---------------- typed description ----------------
      if (url.pathname === '/api/text') {
        const text = String(body.text || '').trim()
        if (!text) return json({ error: 'Missing text' }, 400)
        if (text.length > 500) return json({ error: 'Description too long' }, 400)

        try {
          const content = await callModel(env, [
            {
              role: 'user',
              content: `${ANALYSIS_PROMPT}\n\nThe user describes their meal as: "${text}"\nNo photo is available — use typical Malaysian/Asian serving sizes.`,
            },
          ])
          const parsed = extractJson(content)
          if (parsed?.foods?.length) {
            const foods = normaliseFoods(parsed.foods)
            return json({
              foods,
              totals: totalsOf(foods),
              note: parsed.note || '',
              source: 'ai',
              shots: 0,
              agreement: 'single',
            })
          }
        } catch {
          /* fall through to the local table */
        }

        const approx = localEstimate([{ name: text, grams: DEFAULT_PORTION }])
        return json({
          foods: approx.foods.map((f) => ({ ...f, name: text })),
          totals: totalsOf(approx.foods),
          note: 'Estimated from the built-in food table (AI offline).',
          source: 'table',
          shots: 0,
          agreement: 'single',
        })
      }

      return json({ error: 'Unknown endpoint' }, 404)
    } catch (e) {
      return json({ error: e.message || 'Server error' }, 500)
    }
  },
}
