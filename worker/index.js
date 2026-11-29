// Food scanner API Worker.
//
// POST /api/scan  { image: "data:image/jpeg;base64,…" }
//   → { foods: [{ name, grams, kcal, protein, carbs, fat, confidence }], totals, notes }
//
// POST /api/label { image: "data:…" }
//   → parses a nutrition label photo into per-100g values
//
// POST /api/text  { text: "nasi lemak with fried chicken" }
//   → same shape as /api/scan, no image
//
// The vision model key lives in Cloudflare secrets (ROOTSYS_API_KEY) so it is
// never shipped to the browser. Set it with:
//   npx wrangler secret put ROOTSYS_API_KEY
//
// Falls back to a built-in Malaysian/Asian food table when the model is
// unreachable, so the app always returns an estimate.

const API_URL = 'https://rootsys.cloud/v1/chat/completions'
const MODEL = 'glm-5.4'

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Max-Age': '86400',
}

// --- local fallback table: per 100 g -------------------------------------
// Calories in kcal, macros in grams. Malaysian + common Asian foods first.
const FOOD_TABLE = {
  'nasi lemak': { kcal: 194, p: 4.2, c: 25.6, f: 8.7 },
  'nasi putih': { kcal: 130, p: 2.7, c: 28.2, f: 0.3 },
  'nasi goreng': { kcal: 168, p: 4.5, c: 24.1, f: 6.2 },
  'mee goreng': { kcal: 181, p: 5.4, c: 25.8, f: 6.5 },
  'char kway teow': { kcal: 172, p: 6.1, c: 22.4, f: 6.8 },
  'laksa': { kcal: 92, p: 4.8, c: 9.1, f: 4.2 },
  'rendang ayam': { kcal: 192, p: 17.4, c: 4.1, f: 12.2 },
  'ayam goreng': { kcal: 246, p: 19.8, c: 8.4, f: 14.9 },
  'ayam bakar': { kcal: 165, p: 24.1, c: 1.2, f: 6.9 },
  'sate ayam': { kcal: 158, p: 18.2, c: 4.8, f: 7.4 },
  'roti canai': { kcal: 302, p: 6.4, c: 38.5, f: 13.8 },
  'roti telur': { kcal: 288, p: 8.9, c: 33.2, f: 13.1 },
  'teh tarik': { kcal: 62, p: 1.8, c: 9.4, f: 2.1 },
  'milo ais': { kcal: 78, p: 2.1, c: 12.8, f: 2.4 },
  'kuih lapis': { kcal: 271, p: 2.4, c: 51.2, f: 6.8 },
  'ikan bakar': { kcal: 148, p: 22.6, c: 0.9, f: 6.1 },
  'sup ayam': { kcal: 46, p: 4.8, c: 2.1, f: 2.2 },
  'broccoli': { kcal: 34, p: 2.8, c: 6.6, f: 0.4 },
  'rice': { kcal: 130, p: 2.7, c: 28.2, f: 0.3 },
  'white rice': { kcal: 130, p: 2.7, c: 28.2, f: 0.3 },
  'brown rice': { kcal: 112, p: 2.6, c: 23.5, f: 0.9 },
  'chicken breast': { kcal: 165, p: 31.0, c: 0.0, f: 3.6 },
  'grilled chicken': { kcal: 165, p: 31.0, c: 0.0, f: 3.6 },
  'fried chicken': { kcal: 246, p: 19.8, c: 8.4, f: 14.9 },
  'beef': { kcal: 250, p: 26.0, c: 0.0, f: 15.0 },
  'salmon': { kcal: 208, p: 20.4, c: 0.0, f: 13.4 },
  'tuna': { kcal: 132, p: 28.2, c: 0.0, f: 1.3 },
  'egg': { kcal: 155, p: 13.0, c: 1.1, f: 11.0 },
  'boiled egg': { kcal: 155, p: 13.0, c: 1.1, f: 11.0 },
  'fried egg': { kcal: 196, p: 13.6, c: 0.8, f: 15.3 },
  'tofu': { kcal: 76, p: 8.1, c: 1.9, f: 4.8 },
  'tempeh': { kcal: 192, p: 20.3, c: 7.6, f: 10.8 },
  'banana': { kcal: 89, p: 1.1, c: 22.8, f: 0.3 },
  'apple': { kcal: 52, p: 0.3, c: 13.8, f: 0.2 },
  'orange': { kcal: 47, p: 0.9, c: 11.8, f: 0.1 },
  'mango': { kcal: 60, p: 0.8, c: 15.0, f: 0.4 },
  'bread': { kcal: 265, p: 9.0, c: 49.0, f: 3.2 },
  'roti': { kcal: 265, p: 9.0, c: 49.0, f: 3.2 },
  'pasta': { kcal: 158, p: 5.8, c: 30.9, f: 0.9 },
  'noodles': { kcal: 138, p: 4.5, c: 25.2, f: 2.1 },
  'potato': { kcal: 77, p: 2.0, c: 17.5, f: 0.1 },
  'french fries': { kcal: 312, p: 3.4, c: 41.0, f: 15.0 },
  'salad': { kcal: 15, p: 1.4, c: 2.9, f: 0.2 },
  'tomato': { kcal: 18, p: 0.9, c: 3.9, f: 0.2 },
  'cucumber': { kcal: 15, p: 0.7, c: 3.6, f: 0.1 },
  'carrot': { kcal: 41, p: 0.9, c: 9.6, f: 0.2 },
  'spinach': { kcal: 23, p: 2.9, c: 3.6, f: 0.4 },
  'cheese': { kcal: 402, p: 25.0, c: 1.3, f: 33.0 },
  'milk': { kcal: 42, p: 3.4, c: 5.0, f: 1.0 },
  'yogurt': { kcal: 59, p: 10.0, c: 3.6, f: 0.4 },
  'butter': { kcal: 717, p: 0.9, c: 0.1, f: 81.0 },
  'coconut milk': { kcal: 230, p: 2.3, c: 5.5, f: 23.8 },
  'peanut butter': { kcal: 588, p: 25.0, c: 20.0, f: 50.0 },
  'almond': { kcal: 579, p: 21.2, c: 21.6, f: 49.9 },
  'chocolate': { kcal: 546, p: 4.9, c: 61.2, f: 31.3 },
  'ice cream': { kcal: 207, p: 3.5, c: 24.0, f: 11.0 },
  'pizza': { kcal: 266, p: 11.0, c: 33.0, f: 10.0 },
  'burger': { kcal: 254, p: 12.9, c: 25.4, f: 11.5 },
  'sandwich': { kcal: 219, p: 9.8, c: 24.5, f: 8.8 },
  'sushi': { kcal: 145, p: 6.9, c: 27.2, f: 1.3 },
  'dim sum': { kcal: 148, p: 7.2, c: 18.4, f: 5.2 },
  'satay': { kcal: 158, p: 18.2, c: 4.8, f: 7.4 },
  'sambal': { kcal: 76, p: 1.9, c: 8.2, f: 4.1 },
  'kangkung': { kcal: 19, p: 2.6, c: 3.1, f: 0.2 },
  'dhal': { kcal: 116, p: 6.8, c: 15.6, f: 2.6 },
  'curry': { kcal: 128, p: 6.2, c: 8.4, f: 8.1 },
}

const DEFAULT_PORTION = 150

function localEstimate(items) {
  let matched = 0
  const foods = items.map((it) => {
    const key = (it.name || '').toLowerCase().trim()
    const hit =
      FOOD_TABLE[key] ||
      Object.entries(FOOD_TABLE).find(([k]) => key.includes(k))?.[1] ||
      null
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

const ANALYSIS_PROMPT = `You are a nutrition analyst. Look at the food in this image and identify EVERY distinct food item.

Rules:
- Estimate the portion in grams from visual cues (plate size, cutlery, hands, typical serving).
- Give realistic nutrition for THAT portion, not per 100 g.
- Use local names when the food is Malaysian/Asian (nasi lemak, roti canai, char kway teow, teh tarik…), otherwise the common English name.
- Count cooking oil, sauces, dips and drinks if present.
- Be honest about uncertainty: confidence "high" when the food is clearly identifiable, "medium" when plausible, "low" when guessing.

Reply with ONLY this JSON, no markdown, no prose:
{"foods":[{"name":"string","grams":number,"kcal":number,"protein":number,"carbs":number,"fat":number,"confidence":"high|medium|low"}],"note":"short caveat about the estimate"}`

const LABEL_PROMPT = `Read this nutrition label photo and extract the values.

Reply with ONLY this JSON, no markdown, no prose:
{"servingGrams":number|null,"per100":{"kcal":number,"protein":number,"carbs":number,"fat":number},"productName":"string","confidence":"high|medium|low"}

If the label is per serving rather than per 100 g, convert using servingGrams. If the label is unreadable, reply {"error":"unreadable"}.`

async function callModel(env, messages) {
  if (!env.ROOTSYS_API_KEY) {
    throw new Error('ROOTSYS_API_KEY secret is not set on this Worker')
  }
  const res = await fetch(API_URL, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${env.ROOTSYS_API_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ model: MODEL, messages, max_tokens: 1200, temperature: 0.2 }),
  })
  if (!res.ok) {
    const t = await res.text()
    throw new Error(`Model error ${res.status}: ${t.slice(0, 200)}`)
  }
  const data = await res.json()
  return data?.choices?.[0]?.message?.content || ''
}

// Models sometimes wrap JSON in fences or add a sentence — dig out the object.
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

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...CORS, 'Content-Type': 'application/json' },
  })
}

function clampImage(dataUrl) {
  if (typeof dataUrl !== 'string') return null
  if (!/^data:image\/(png|jpe?g|webp|gif);base64,/.test(dataUrl)) return null
  // ~4.5 MB of base64 keeps us well inside the model's limits.
  if (dataUrl.length > 6_000_000) return null
  return dataUrl
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url)

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS })
    }
    if (request.method !== 'POST') {
      return json({ error: 'Use POST' }, 405)
    }

    let body
    try {
      body = await request.json()
    } catch {
      return json({ error: 'Invalid JSON body' }, 400)
    }

    try {
      // ---- photo → food items ----
      if (url.pathname === '/api/scan') {
        const image = clampImage(body.image)
        if (!image) return json({ error: 'Missing or unsupported image' }, 400)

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
        if (!parsed?.foods?.length) {
          return json({ error: 'Could not identify food in that photo', raw: content.slice(0, 300) }, 422)
        }
        const foods = parsed.foods.map((f) => ({
          name: String(f.name || 'Unknown').slice(0, 80),
          grams: Math.max(1, Math.round(Number(f.grams) || DEFAULT_PORTION)),
          kcal: Math.max(0, Math.round(Number(f.kcal) || 0)),
          protein: Math.max(0, +(Number(f.protein) || 0).toFixed(1)),
          carbs: Math.max(0, +(Number(f.carbs) || 0).toFixed(1)),
          fat: Math.max(0, +(Number(f.fat) || 0).toFixed(1)),
          confidence: f.confidence || 'medium',
        }))
        return json({ foods, totals: totalsOf(foods), note: parsed.note || '' })
      }

      // ---- nutrition label → per-100 g ----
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

      // ---- typed description → food items (no photo) ----
      if (url.pathname === '/api/text') {
        const text = String(body.text || '').trim()
        if (!text) return json({ error: 'Missing text' }, 400)
        if (text.length > 500) return json({ error: 'Description too long' }, 400)

        try {
          const content = await callModel(env, [
            {
              role: 'user',
              content: `${ANALYSIS_PROMPT}\n\nThe user describes their meal as: "${text}"`,
            },
          ])
          const parsed = extractJson(content)
          if (parsed?.foods?.length) {
            const foods = parsed.foods.map((f) => ({
              name: String(f.name || 'Unknown').slice(0, 80),
              grams: Math.max(1, Math.round(Number(f.grams) || DEFAULT_PORTION)),
              kcal: Math.max(0, Math.round(Number(f.kcal) || 0)),
              protein: Math.max(0, +(Number(f.protein) || 0).toFixed(1)),
              carbs: Math.max(0, +(Number(f.carbs) || 0).toFixed(1)),
              fat: Math.max(0, +(Number(f.fat) || 0).toFixed(1)),
              confidence: f.confidence || 'medium',
            }))
            return json({ foods, totals: totalsOf(foods), note: parsed.note || '', source: 'ai' })
          }
        } catch {
          /* fall through to the local table */
        }

        // Model unavailable — the offline table still answers.
        const approx = localEstimate([{ name: text, grams: DEFAULT_PORTION }])
        return json({
          foods: approx.foods.map((f) => ({ ...f, name: text })),
          totals: totalsOf(approx.foods),
          note: 'Estimated from the built-in food table (AI offline).',
          source: 'table',
        })
      }

      return json({ error: 'Unknown endpoint' }, 404)
    } catch (e) {
      return json({ error: e.message || 'Server error' }, 500)
    }
  },
}
