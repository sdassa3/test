// Seedance 2.0 video generation via APIMart (OpenAI-compatible endpoint).
// The user's API key is stored only in their browser (localStorage) and sent
// directly to api.apimart.ai — never to any server of ours.

const BASE = 'https://api.apimart.ai/v1'
const MODEL = 'seedance-2.0'

export const RESOLUTIONS = ['480p', '720p', '1080p', '4k']
export const SIZES = ['16:9', '9:16', '1:1', '4:3', '3:4', '21:9']

export function loadKey() {
  try {
    return localStorage.getItem('tinypress-apimart-key') || ''
  } catch {
    return ''
  }
}

export function saveKey(key) {
  try {
    if (key) localStorage.setItem('tinypress-apimart-key', key)
    else localStorage.removeItem('tinypress-apimart-key')
  } catch {
    /* private mode */
  }
}

async function apiFetch(path, key, options) {
  let res
  try {
    res = await fetch(`${BASE}${path}`, {
      ...options,
      headers: {
        Authorization: `Bearer ${key}`,
        'Content-Type': 'application/json',
        ...(options?.headers || {}),
      },
    })
  } catch {
    throw new Error('Network error — check your connection and try again')
  }
  let data = null
  try {
    data = await res.json()
  } catch {
    /* non-JSON error body */
  }
  if (!res.ok) {
    const msg =
      data?.error?.message ||
      (res.status === 401
        ? 'Invalid API key — check it at apimart.ai/keys'
        : res.status === 429
          ? 'Too many requests — wait a moment and retry'
          : res.status === 402 || /balance|credit/i.test(data?.error?.message || '')
            ? 'Insufficient APIMart balance — top up from $1 at apimart.ai'
            : `API error ${res.status}`)
    const err = new Error(msg)
    err.status = res.status
    throw err
  }
  return data
}

// Submit a generation job. Returns the task id.
export async function generateVideo(key, params) {
  const body = {
    model: MODEL,
    prompt: params.prompt,
    duration: params.duration,
    size: params.size,
    resolution: params.resolution,
    generate_audio: !!params.generateAudio,
  }
  if (params.imageUrl) body.image_urls = [params.imageUrl]
  const data = await apiFetch('/videos/generations', key, {
    method: 'POST',
    body: JSON.stringify(body),
  })
  const id = data?.data?.id || data?.id || data?.task_id
  if (!id) throw new Error('API did not return a task id')
  return id
}

// Poll once. Returns { status, videoUrl, cost, error }.
export async function pollTask(key, taskId) {
  const data = await apiFetch(`/tasks/${taskId}`, key)
  const t = data?.data || data
  const status = t?.status || 'pending'
  const out = { status, cost: t?.cost ?? null, videoUrl: null, error: null }
  if (status === 'completed') {
    const v =
      t?.result?.video?.url ||
      t?.result?.videos?.[0]?.url ||
      t?.result?.url ||
      t?.output?.[0] ||
      null
    out.videoUrl = v
    if (!v) out.status = 'failed'
    out.error = v ? null : 'Task completed but no video URL was returned'
  } else if (status === 'failed') {
    out.error = t?.error?.message || t?.failure_reason || 'Generation failed — try rewording the prompt'
  }
  return out
}
