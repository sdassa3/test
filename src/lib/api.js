// Thin client for the /api/* worker endpoints. All model calls happen server-side
// so the vision key never reaches the browser.

async function post(path, body) {
  let res
  try {
    res = await fetch(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
  } catch {
    throw new Error('Network error — check your connection')
  }
  let data = null
  try {
    data = await res.json()
  } catch {
    /* non-JSON */
  }
  if (!res.ok) throw new Error(data?.error || `Request failed (${res.status})`)
  return data
}

// Downscale + JPEG-encode in the browser before upload: keeps requests small
// and costs nothing on the Worker side.
export function prepareImage(file, maxEdge = 1280, quality = 0.82) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file)
    const img = new Image()
    img.onload = () => {
      URL.revokeObjectURL(url)
      const scale = Math.min(1, maxEdge / Math.max(img.width, img.height))
      const w = Math.max(1, Math.round(img.width * scale))
      const h = Math.max(1, Math.round(img.height * scale))
      const canvas = document.createElement('canvas')
      canvas.width = w
      canvas.height = h
      const ctx = canvas.getContext('2d')
      ctx.drawImage(img, 0, 0, w, h)
      resolve(canvas.toDataURL('image/jpeg', quality))
    }
    img.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new Error('Could not read that image'))
    }
    img.src = url
  })
}

export const scanPhoto = (image, note) => post('/api/scan', { image, note })
export const scanText = (text) => post('/api/text', { text })
export const scanLabel = (image) => post('/api/label', { image })
