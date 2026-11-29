// Video generation via a server-side proxy. Unlike the image/ZIP paths, these
// files DO leave the device — the UI says so explicitly before anything sends.

export const VIDEO_MODELS = [
  { id: 'seedance-2.0', label: 'Seedance 2.0 — full', rate: 0.142, maxRes: '4k' },
  { id: 'seedance-2.0-fast', label: 'Seedance 2.0 — fast', rate: 0.045, maxRes: '1080p' },
  { id: 'seedance-2.0-mini', label: 'Seedance 2.0 — mini', rate: 0.022, maxRes: '720p' },
]

// Effective per-second rates by resolution, in USD (full model).
export const RESOLUTIONS = [
  { id: '480p', label: '480p', rate: 0.066 },
  { id: '720p', label: '720p', rate: 0.142 },
  { id: '1080p', label: '1080p', rate: 0.3544 },
  { id: '4k', label: '4K', rate: 0.722 },
]

export const RATIOS = [
  { id: '16:9', label: '16:9 — landscape' },
  { id: '9:16', label: '9:16 — vertical' },
  { id: '1:1', label: '1:1 — square' },
  { id: '4:3', label: '4:3' },
  { id: '3:4', label: '3:4' },
  { id: '21:9', label: '21:9 — cinema' },
]

export const MIN_SECONDS = 4
export const MAX_SECONDS = 15

export const isVideoFile = (file) =>
  /^video\/(mp4|webm|quicktime|x-matroska)$/i.test(file.type) || /\.(mp4|webm|mov|mkv)$/i.test(file.name)

/** Estimated USD charge for one job. The authoritative number is what the task reports back. */
export function estimateCost(resolution, seconds, modelId) {
  const res = RESOLUTIONS.find((r) => r.id === resolution) || RESOLUTIONS[1]
  const model = VIDEO_MODELS.find((m) => m.id === modelId) || VIDEO_MODELS[0]
  const scale = model.id === 'seedance-2.0' ? 1 : model.rate / RESOLUTIONS[1].rate
  return res.rate * scale * Math.min(MAX_SECONDS, Math.max(MIN_SECONDS, seconds))
}

export const formatUSD = (n) =>
  n <= 0 ? '$0' : n < 0.01 ? `$${n.toFixed(4)}` : `$${n.toFixed(2)}`

/**
 * Grab a still frame from a video file and upload it as a data URL so it can be
 * used as a first frame. Runs locally via canvas — only the still is sent.
 */
export function extractFirstFrame(file, maxWidth = 1280) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file)
    const video = document.createElement('video')
    video.muted = true
    video.playsInline = true
    video.preload = 'metadata'
    video.src = url

    const fail = (msg) => {
      URL.revokeObjectURL(url)
      reject(new Error(msg))
    }
    const timer = setTimeout(() => fail('Timed out reading this video'), 20000)

    video.onloadedmetadata = () => {
      const t = Math.min(0.1, (video.duration || 1) / 2)
      video.currentTime = Number.isFinite(t) ? t : 0
    }

    video.onseeked = () => {
      clearTimeout(timer)
      let w = video.videoWidth || maxWidth
      let h = video.videoHeight || maxWidth
      if (w > maxWidth) {
        h = Math.round(h * (maxWidth / w))
        w = maxWidth
      }
      const canvas = document.createElement('canvas')
      canvas.width = w
      canvas.height = h
      canvas.getContext('2d').drawImage(video, 0, 0, w, h)
      URL.revokeObjectURL(url)
      resolve({ dataUrl: canvas.toDataURL('image/jpeg', 0.85), width: w, height: h })
    }

    video.onerror = () => {
      clearTimeout(timer)
      fail('This browser cannot decode that video (try MP4/H.264)')
    }
  })
}

const safeJson = async (res) => {
  const text = await res.text()
  try {
    return JSON.parse(text)
  } catch {
    throw new Error(text.slice(0, 200) || `Request failed (${res.status})`)
  }
}

/** Submit a job. Returns { id, status, url, cost }. */
export async function submitVideoJob(payload) {
  const res = await fetch('/api/video', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload),
  })
  const data = await safeJson(res)
  if (!res.ok) throw new Error(data.error || `Submit failed (${res.status})`)
  if (!data.id) throw new Error('Provider did not return a task id')
  return data
}

/** Poll a job until it completes or fails. onTick receives each normalised task. */
export async function pollVideoJob(id, onTick, { intervalMs = 4000, timeoutMs = 8 * 60 * 1000 } = {}) {
  const started = Date.now()
  for (;;) {
    const res = await fetch(`/api/video/${encodeURIComponent(id)}`)
    const data = await safeJson(res)
    if (!res.ok) throw new Error(data.error || 'Poll failed')
    onTick?.(data)
    if (data.status === 'completed') {
      if (!data.url) throw new Error('Task finished without a video URL')
      return data
    }
    if (data.status === 'failed') throw new Error(data.error || 'Generation failed')
    if (Date.now() - started > timeoutMs) throw new Error('Timed out waiting for the render')
    await new Promise((r) => setTimeout(r, intervalMs))
  }
}
