// Food database.
//
// Primary source is a bundled table (instant, offline, no rate limits). It is
// seeded with Malaysian/Asian staples plus common Western foods, and grows as
// the user saves their own custom foods.
//
// OpenFoodFacts is used only for barcode lookup, which is the one thing a local
// table can't do. Their search endpoint rate-limits anonymous callers, so it is
// never on the critical path.

// per 100 g: kcal, protein, carbs, fat
// `serving` is a realistic single portion in grams, `unit` what people call it.
export const SEED_FOODS = [
  // ---- Malaysian / Asian staples ----
  { name: 'Nasi Lemak', cat: 'Malaysian', kcal: 194, p: 4.2, c: 25.6, f: 8.7, serving: 250, unit: 'plate' },
  { name: 'Nasi Putih (White Rice)', cat: 'Rice', kcal: 130, p: 2.7, c: 28.2, f: 0.3, serving: 200, unit: 'cup' },
  { name: 'Nasi Goreng', cat: 'Malaysian', kcal: 168, p: 4.5, c: 24.1, f: 6.2, serving: 300, unit: 'plate' },
  { name: 'Nasi Biryani', cat: 'Malaysian', kcal: 183, p: 6.2, c: 26.4, f: 6.1, serving: 300, unit: 'plate' },
  { name: 'Mee Goreng', cat: 'Malaysian', kcal: 181, p: 5.4, c: 25.8, f: 6.5, serving: 300, unit: 'plate' },
  { name: 'Char Kway Teow', cat: 'Malaysian', kcal: 172, p: 6.1, c: 22.4, f: 6.8, serving: 300, unit: 'plate' },
  { name: 'Laksa', cat: 'Malaysian', kcal: 92, p: 4.8, c: 9.1, f: 4.2, serving: 400, unit: 'bowl' },
  { name: 'Roti Canai', cat: 'Malaysian', kcal: 302, p: 6.4, c: 38.5, f: 13.8, serving: 80, unit: 'piece' },
  { name: 'Roti Telur', cat: 'Malaysian', kcal: 288, p: 8.9, c: 33.2, f: 13.1, serving: 120, unit: 'piece' },
  { name: 'Rendang Ayam', cat: 'Malaysian', kcal: 192, p: 17.4, c: 4.1, f: 12.2, serving: 150, unit: 'portion' },
  { name: 'Ayam Goreng', cat: 'Malaysian', kcal: 246, p: 19.8, c: 8.4, f: 14.9, serving: 120, unit: 'piece' },
  { name: 'Ayam Bakar', cat: 'Malaysian', kcal: 165, p: 24.1, c: 1.2, f: 6.9, serving: 150, unit: 'piece' },
  { name: 'Sate Ayam', cat: 'Malaysian', kcal: 158, p: 18.2, c: 4.8, f: 7.4, serving: 100, unit: '5 sticks' },
  { name: 'Teh Tarik', cat: 'Drinks', kcal: 62, p: 1.8, c: 9.4, f: 2.1, serving: 250, unit: 'cup' },
  { name: 'Milo Ais', cat: 'Drinks', kcal: 78, p: 2.1, c: 12.8, f: 2.4, serving: 250, unit: 'glass' },
  { name: 'Kopi O', cat: 'Drinks', kcal: 3, p: 0.1, c: 0.5, f: 0, serving: 250, unit: 'cup' },
  { name: 'Ikan Bakar', cat: 'Malaysian', kcal: 148, p: 22.6, c: 0.9, f: 6.1, serving: 150, unit: 'fillet' },
  { name: 'Sup Ayam', cat: 'Malaysian', kcal: 46, p: 4.8, c: 2.1, f: 2.2, serving: 300, unit: 'bowl' },
  { name: 'Sambal', cat: 'Condiment', kcal: 76, p: 1.9, c: 8.2, f: 4.1, serving: 20, unit: 'tbsp' },
  { name: 'Kangkung Belacan', cat: 'Vegetable', kcal: 62, p: 2.6, c: 4.1, f: 4.2, serving: 150, unit: 'portion' },
  { name: 'Dhal Curry', cat: 'Malaysian', kcal: 116, p: 6.8, c: 15.6, f: 2.6, serving: 200, unit: 'bowl' },
  { name: 'Kuih Lapis', cat: 'Snack', kcal: 271, p: 2.4, c: 51.2, f: 6.8, serving: 40, unit: 'piece' },
  { name: 'Pisang Goreng', cat: 'Snack', kcal: 258, p: 2.1, c: 38.4, f: 10.2, serving: 60, unit: 'piece' },
  { name: 'Nasi Kerabu', cat: 'Malaysian', kcal: 152, p: 5.1, c: 22.8, f: 4.6, serving: 300, unit: 'plate' },
  { name: 'Wantan Mee', cat: 'Malaysian', kcal: 165, p: 7.2, c: 24.1, f: 4.8, serving: 300, unit: 'bowl' },
  { name: 'Curry Mee', cat: 'Malaysian', kcal: 128, p: 6.2, c: 8.4, f: 8.1, serving: 400, unit: 'bowl' },
  { name: 'Hainanese Chicken Rice', cat: 'Malaysian', kcal: 178, p: 12.4, c: 21.2, f: 5.2, serving: 350, unit: 'plate' },

  // ---- Proteins ----
  { name: 'Chicken Breast, Grilled', cat: 'Protein', kcal: 165, p: 31, c: 0, f: 3.6, serving: 150, unit: 'breast' },
  { name: 'Chicken Thigh, Roasted', cat: 'Protein', kcal: 209, p: 26, c: 0, f: 10.9, serving: 120, unit: 'thigh' },
  { name: 'Beef, Lean', cat: 'Protein', kcal: 250, p: 26, c: 0, f: 15, serving: 150, unit: 'steak' },
  { name: 'Salmon, Baked', cat: 'Protein', kcal: 208, p: 20.4, c: 0, f: 13.4, serving: 150, unit: 'fillet' },
  { name: 'Tuna, Canned in Water', cat: 'Protein', kcal: 132, p: 28.2, c: 0, f: 1.3, serving: 100, unit: 'can' },
  { name: 'Egg, Boiled', cat: 'Protein', kcal: 155, p: 13, c: 1.1, f: 11, serving: 50, unit: 'egg' },
  { name: 'Egg, Fried', cat: 'Protein', kcal: 196, p: 13.6, c: 0.8, f: 15.3, serving: 50, unit: 'egg' },
  { name: 'Tofu, Firm', cat: 'Protein', kcal: 76, p: 8.1, c: 1.9, f: 4.8, serving: 100, unit: 'block' },
  { name: 'Tempeh', cat: 'Protein', kcal: 192, p: 20.3, c: 7.6, f: 10.8, serving: 100, unit: 'portion' },
  { name: 'Prawns, Cooked', cat: 'Protein', kcal: 99, p: 24, c: 0.2, f: 0.3, serving: 100, unit: 'portion' },

  // ---- Carbs & grains ----
  { name: 'Brown Rice, Cooked', cat: 'Rice', kcal: 112, p: 2.6, c: 23.5, f: 0.9, serving: 200, unit: 'cup' },
  { name: 'Bread, White', cat: 'Carb', kcal: 265, p: 9, c: 49, f: 3.2, serving: 30, unit: 'slice' },
  { name: 'Bread, Wholemeal', cat: 'Carb', kcal: 247, p: 13, c: 41, f: 3.4, serving: 30, unit: 'slice' },
  { name: 'Pasta, Cooked', cat: 'Carb', kcal: 158, p: 5.8, c: 30.9, f: 0.9, serving: 200, unit: 'cup' },
  { name: 'Noodles, Cooked', cat: 'Carb', kcal: 138, p: 4.5, c: 25.2, f: 2.1, serving: 200, unit: 'cup' },
  { name: 'Oats, Dry', cat: 'Carb', kcal: 389, p: 16.9, c: 66.3, f: 6.9, serving: 40, unit: 'serving' },
  { name: 'Potato, Boiled', cat: 'Carb', kcal: 77, p: 2, c: 17.5, f: 0.1, serving: 150, unit: 'medium' },
  { name: 'Sweet Potato', cat: 'Carb', kcal: 86, p: 1.6, c: 20.1, f: 0.1, serving: 150, unit: 'medium' },
  { name: 'French Fries', cat: 'Fast Food', kcal: 312, p: 3.4, c: 41, f: 15, serving: 100, unit: 'small' },

  // ---- Vegetables & fruit ----
  { name: 'Broccoli, Steamed', cat: 'Vegetable', kcal: 34, p: 2.8, c: 6.6, f: 0.4, serving: 100, unit: 'cup' },
  { name: 'Spinach, Raw', cat: 'Vegetable', kcal: 23, p: 2.9, c: 3.6, f: 0.4, serving: 60, unit: 'handful' },
  { name: 'Salad, Mixed Greens', cat: 'Vegetable', kcal: 25, p: 1.4, c: 4.5, f: 0.3, serving: 100, unit: 'bowl' },
  { name: 'Tomato', cat: 'Vegetable', kcal: 18, p: 0.9, c: 3.9, f: 0.2, serving: 100, unit: 'medium' },
  { name: 'Cucumber', cat: 'Vegetable', kcal: 15, p: 0.7, c: 3.6, f: 0.1, serving: 100, unit: 'half' },
  { name: 'Carrot', cat: 'Vegetable', kcal: 41, p: 0.9, c: 9.6, f: 0.2, serving: 80, unit: 'medium' },
  { name: 'Banana', cat: 'Fruit', kcal: 89, p: 1.1, c: 22.8, f: 0.3, serving: 120, unit: 'medium' },
  { name: 'Apple', cat: 'Fruit', kcal: 52, p: 0.3, c: 13.8, f: 0.2, serving: 180, unit: 'medium' },
  { name: 'Orange', cat: 'Fruit', kcal: 47, p: 0.9, c: 11.8, f: 0.1, serving: 140, unit: 'medium' },
  { name: 'Mango', cat: 'Fruit', kcal: 60, p: 0.8, c: 15, f: 0.4, serving: 200, unit: 'medium' },
  { name: 'Papaya', cat: 'Fruit', kcal: 43, p: 0.5, c: 10.8, f: 0.3, serving: 150, unit: 'slice' },
  { name: 'Watermelon', cat: 'Fruit', kcal: 30, p: 0.6, c: 7.6, f: 0.2, serving: 200, unit: 'slice' },

  // ---- Dairy & extras ----
  { name: 'Milk, Full Cream', cat: 'Dairy', kcal: 64, p: 3.4, c: 5, f: 3.6, serving: 250, unit: 'glass' },
  { name: 'Milk, Low Fat', cat: 'Dairy', kcal: 42, p: 3.4, c: 5, f: 1, serving: 250, unit: 'glass' },
  { name: 'Yogurt, Plain', cat: 'Dairy', kcal: 59, p: 10, c: 3.6, f: 0.4, serving: 150, unit: 'pot' },
  { name: 'Cheese, Cheddar', cat: 'Dairy', kcal: 402, p: 25, c: 1.3, f: 33, serving: 30, unit: 'slice' },
  { name: 'Butter', cat: 'Fat', kcal: 717, p: 0.9, c: 0.1, f: 81, serving: 10, unit: 'tsp' },
  { name: 'Coconut Milk', cat: 'Fat', kcal: 230, p: 2.3, c: 5.5, f: 23.8, serving: 60, unit: 'cup' },
  { name: 'Peanut Butter', cat: 'Fat', kcal: 588, p: 25, c: 20, f: 50, serving: 30, unit: 'tbsp' },
  { name: 'Almonds', cat: 'Snack', kcal: 579, p: 21.2, c: 21.6, f: 49.9, serving: 30, unit: 'handful' },

  // ---- Fast food & snacks ----
  { name: 'Burger, Beef', cat: 'Fast Food', kcal: 254, p: 12.9, c: 25.4, f: 11.5, serving: 215, unit: 'burger' },
  { name: 'Pizza, Cheese', cat: 'Fast Food', kcal: 266, p: 11, c: 33, f: 10, serving: 100, unit: 'slice' },
  { name: 'Fried Chicken, Fast Food', cat: 'Fast Food', kcal: 320, p: 26, c: 6, f: 22, serving: 120, unit: 'piece' },
  { name: 'Sushi Roll', cat: 'Fast Food', kcal: 145, p: 6.9, c: 27.2, f: 1.3, serving: 180, unit: '6 pcs' },
  { name: 'Sandwich, Chicken', cat: 'Fast Food', kcal: 219, p: 9.8, c: 24.5, f: 8.8, serving: 180, unit: 'sandwich' },
  { name: 'Chocolate Bar', cat: 'Snack', kcal: 546, p: 4.9, c: 61.2, f: 31.3, serving: 45, unit: 'bar' },
  { name: 'Ice Cream', cat: 'Snack', kcal: 207, p: 3.5, c: 24, f: 11, serving: 100, unit: 'scoop' },
  { name: 'Potato Chips', cat: 'Snack', kcal: 536, p: 7, c: 53, f: 34, serving: 30, unit: 'pack' },
  { name: 'Protein Shake', cat: 'Drinks', kcal: 120, p: 24, c: 3, f: 1.5, serving: 350, unit: 'shake' },
  { name: 'Cola', cat: 'Drinks', kcal: 42, p: 0, c: 10.6, f: 0, serving: 330, unit: 'can' },
  { name: 'Beer', cat: 'Drinks', kcal: 43, p: 0.5, c: 3.6, f: 0, serving: 330, unit: 'can' },
]

// Fold a food row + a gram amount into a diary-ready entry payload.
export function toTotals(food, grams) {
  const s = grams / 100
  return {
    kcal: Math.round(food.kcal * s),
    protein: Math.round(food.p * s * 10) / 10,
    carbs: Math.round(food.c * s * 10) / 10,
    fat: Math.round(food.f * s * 10) / 10,
  }
}

const CUSTOM_KEY = 'nutriscan-custom-foods'

export function loadCustomFoods() {
  try {
    const raw = localStorage.getItem(CUSTOM_KEY)
    const list = raw ? JSON.parse(raw) : []
    return Array.isArray(list) ? list : []
  } catch {
    return []
  }
}

export function saveCustomFoods(list) {
  try {
    localStorage.setItem(CUSTOM_KEY, JSON.stringify(list.slice(-300)))
    return true
  } catch {
    return false
  }
}

// Case-insensitive, word-prefix search across name and category.
export function searchFoods(query, custom = [], limit = 40) {
  const q = query.trim().toLowerCase()
  const all = [...custom.map((f) => ({ ...f, custom: true })), ...SEED_FOODS]
  if (!q) return all.slice(0, limit)

  const terms = q.split(/\s+/).filter(Boolean)
  const scored = []
  for (const food of all) {
    const name = food.name.toLowerCase()
    const cat = (food.cat || '').toLowerCase()
    let score = 0
    let allMatch = true
    for (const t of terms) {
      if (name.startsWith(t)) score += 3
      else if (name.includes(t)) score += 2
      else if (cat.includes(t)) score += 1
      else {
        allMatch = false
        break
      }
    }
    if (allMatch && score > 0) scored.push({ food, score })
  }
  scored.sort((a, b) => b.score - a.score || a.food.name.length - b.food.name.length)
  return scored.slice(0, limit).map((s) => s.food)
}

// Barcode lookup via OpenFoodFacts (the one thing a local table can't do).
export async function lookupBarcode(code) {
  const clean = String(code || '').replace(/\D/g, '')
  if (clean.length < 8) throw new Error('Barcode too short')
  const url = `https://world.openfoodfacts.org/api/v2/product/${clean}.json?fields=product_name,brands,nutriments,serving_size,image_front_small_url,quantity`
  let res
  try {
    res = await fetch(url, { headers: { 'User-Agent': 'NutriScan/1.0 (food diary)' } })
  } catch {
    throw new Error('Network error — check your connection')
  }
  if (!res.ok) throw new Error('Food database unavailable, try again')
  const data = await res.json()
  if (data.status !== 1 || !data.product) throw new Error('Product not found — try searching by name')

  const p = data.product
  const n = p.nutriments || {}
  const kcal = Number(n['energy-kcal_100g'] ?? 0)
  if (!kcal) throw new Error('That product has no nutrition data')

  return {
    name: [p.product_name, p.brands].filter(Boolean).join(' · ') || 'Scanned product',
    brand: p.brands || '',
    cat: 'Scanned',
    kcal: Math.round(kcal),
    p: Number(n.proteins_100g || 0),
    c: Number(n.carbohydrates_100g || 0),
    f: Number(n.fat_100g || 0),
    serving: 100,
    unit: '100 g',
    image: p.image_front_small_url || null,
    barcode: clean,
  }
}
