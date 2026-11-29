import { useEffect, useRef, useState } from 'react'
import {
  RESOLUTIONS,
  SIZES,
  generateVideo,
  loadKey,
  pollTask,
  saveKey,
} from '../lib/seedance.js'

function triggerDownload(url, name) {
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.target = '_blank'
  a.rel = 'noopener'
  a.click()
}

// Example prompts users can tap instead of typing from scratch.
const EXAMPLES = [
  'Cinematic tracking shot down a rainy city street at night, neon reflections on wet asphalt, film grain',
  'A bowl of ramen with rising steam, chopsticks lift noodles toward the camera, warm light, appetising colour grade',
  'Slow drone flythrough of a minimalist concrete villa at golden hour, infinity pool reflecting the sky',
  'A matte ceramic mug on a rotating stone pedestal, soft studio light, slow parallax camera move',
]

export default function VideoGen() {
  const [apiKey, setApiKey] = useState(loadKey)
  const [showKey, setShowKey] = useState(false)
  const [prompt, setPrompt] = useState('')
  const [duration, setDuration] = useState(5)
  const [size, setSize] = useState('16:9')
  const [resolution, setResolution] = useState('720p')
  const [audio, setAudio] = useState(false)
  const [imageUrl, setImageUrl] = useState('')
  const [job, setJob] = useState(null) // { taskId, status, videoUrl, cost, error }
  const [busy, setBusy] = useState(false)
  const [elapsed, setElapsed] = useState(0)
  const pollRef = useRef(null)
  const timerRef = useRef(null)

  // Stop polling when the component unmounts.
  useEffect(
    () => () => {
      clearInterval(pollRef.current)
      clearInterval(timerRef.current)
    },
    [],
  )

  const startPolling = (taskId, key) => {
    const startedAt = Date.now()
    timerRef.current = setInterval(
      () => setElapsed(Math.round((Date.now() - startedAt) / 1000)),
      1000,
    )
    pollRef.current = setInterval(async () => {
      try {
        const t = await pollTask(key, taskId)
        setJob((j) => (j && j.taskId === taskId ? { ...j, ...t } : j))
        if (t.status === 'completed' || t.status === 'failed') {
          clearInterval(pollRef.current)
          clearInterval(timerRef.current)
          setBusy(false)
        }
      } catch (e) {
        setJob((j) => (j && j.taskId === taskId ? { ...j, status: 'failed', error: e.message } : j))
        clearInterval(pollRef.current)
        clearInterval(timerRef.current)
        setBusy(false)
      }
    }, 5000)
  }

  const submit = async (e) => {
    e.preventDefault()
    if (!apiKey.trim()) {
      setShowKey(true)
      return
    }
    if (!prompt.trim()) return
    setBusy(true)
    setJob({ taskId: null, status: 'submitting', videoUrl: null, cost: null, error: null })
    setElapsed(0)
    try {
      const taskId = await generateVideo(apiKey.trim(), {
        prompt: prompt.trim(),
        duration,
        size,
        resolution,
        generateAudio: audio,
        imageUrl: imageUrl.trim() || null,
      })
      setJob({ taskId, status: 'pending', videoUrl: null, cost: null, error: null })
      startPolling(taskId, apiKey.trim())
    } catch (err) {
      setJob({ taskId: null, status: 'failed', videoUrl: null, cost: null, error: err.message })
      setBusy(false)
    }
  }

  const clear = () => {
    clearInterval(pollRef.current)
    clearInterval(timerRef.current)
    setJob(null)
    setBusy(false)
  }

  const costEstimate = null // exact cost is reported by the API per task

  return (
    <section className="video-gen">
      <div className="key-card">
        <button
          type="button"
          className="key-toggle"
          onClick={() => setShowKey((s) => !s)}
        >
          🔑 API key {apiKey ? '(saved ✓)' : '(needed)'} {showKey ? '▾' : '▸'}
        </button>
        {showKey && (
          <div className="key-body">
            <p className="key-note">
              Video generation uses the <strong>Seedance 2.0</strong> model via APIMart — a paid
              service (~$0.14/sec at 720p). Get a key at{' '}
              <a href="https://go.apimart.ai/k-2c05d3" target="_blank" rel="noopener noreferrer">
                apimart.ai
              </a>
              , top up from $1. Your key is stored <strong>only in this browser</strong> and sent
              straight to the API — never to us.
            </p>
            <div className="key-row">
              <input
                type="password"
                placeholder="sk-…"
                value={apiKey}
                onChange={(e) => {
                  setApiKey(e.target.value)
                  saveKey(e.target.value.trim())
                }}
                autoComplete="off"
                spellCheck="false"
              />
              <button type="button" className="btn" onClick={() => saveKey('')} disabled={!apiKey}>
                Forget
              </button>
            </div>
          </div>
        )}
      </div>

      <form className="settings video-settings" onSubmit={submit}>
        <div className="field">
          <label>Prompt — describe the video</label>
          <textarea
            rows={3}
            placeholder="A bamboo forest path under moonlight, camera glides forward slowly, fireflies drift by…"
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            maxLength={2000}
          />
          <div className="examples">
            {EXAMPLES.map((ex) => (
              <button key={ex} type="button" className="chip" onClick={() => setPrompt(ex)}>
                {ex.length > 42 ? `${ex.slice(0, 42)}…` : ex}
              </button>
            ))}
          </div>
        </div>

        <div className="field-row">
          <div className="field">
            <label>Duration — {duration}s</label>
            <input
              type="range"
              min="4"
              max="15"
              value={duration}
              style={{ '--fill': `${((duration - 4) / 11) * 100}%` }}
              onChange={(e) => setDuration(+e.target.value)}
            />
          </div>
          <div className="field">
            <label>Resolution</label>
            <select value={resolution} onChange={(e) => setResolution(e.target.value)}>
              {RESOLUTIONS.map((r) => (
                <option key={r} value={r}>
                  {r === '4k' ? '4K' : r.toUpperCase()}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label>Aspect ratio</label>
            <select value={size} onChange={(e) => setSize(e.target.value)}>
              {SIZES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="field-row">
          <label className="check">
            <input type="checkbox" checked={audio} onChange={(e) => setAudio(e.target.checked)} />
            🔊 Generate audio
          </label>
        </div>

        <div className="field">
          <label>Image-to-video URL (optional)</label>
          <input
            type="url"
            placeholder="https://example.com/first-frame.jpg — animates this image"
            value={imageUrl}
            onChange={(e) => setImageUrl(e.target.value)}
          />
        </div>

        <div className="video-actions">
          <button className="btn primary big" type="submit" disabled={busy}>
            {busy ? '⏳ Generating…' : '🎬 Generate video'}
          </button>
          {job && !busy && (
            <button className="btn" type="button" onClick={clear}>
              Clear
            </button>
          )}
        </div>
      </form>

      {job && (
        <section className={`video-result ${job.status}`}>
          {job.status === 'submitting' && <p className="v-status">📤 Submitting job…</p>}
          {(job.status === 'pending' || job.status === 'processing') && (
            <p className="v-status">
              ⏳ Generating — {job.status === 'processing' ? 'rendering frames' : 'queued'} ·{' '}
              {elapsed}s elapsed. This takes 1–3 minutes.
            </p>
          )}
          {job.status === 'failed' && <p className="v-status err">❌ {job.error}</p>}
          {job.status === 'completed' && job.videoUrl && (
            <>
              <video src={job.videoUrl} controls playsInline loop />
              <div className="v-meta">
                {job.cost != null && <span>💰 Cost: ${Number(job.cost).toFixed(4)}</span>}
                <span>
                  {resolution} · {size} · {duration}s{audio ? ' · audio' : ''}
                </span>
                <button
                  className="btn primary"
                  onClick={() => triggerDownload(job.videoUrl, `seedance-${job.taskId}.mp4`)}
                >
                  ⬇ Save video
                </button>
              </div>
            </>
          )}
        </section>
      )}
    </section>
  )
}
