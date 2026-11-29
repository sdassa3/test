import { useEffect, useRef, useState } from 'react'
import Hls from 'hls.js'

// Route the upstream manifest through our own Worker (/proxy) so the CDN
// gets the Referer it demands and the browser gets CORS headers.
export const proxied = (url) => `/proxy?u=${encodeURIComponent(url)}`

// HLS player with automatic quality recovery + clear failure reporting.
export default function Player({ channel, onError }) {
  const videoRef = useRef(null)
  const hlsRef = useRef(null)
  const [state, setState] = useState('loading') // loading | playing | error
  const [levels, setLevels] = useState([])
  const [currentLevel, setCurrentLevel] = useState(-1) // -1 = auto
  const [muted, setMuted] = useState(true)

  useEffect(() => {
    const video = videoRef.current
    if (!video || !channel?.stream) return
    setState('loading')
    setLevels([])
    let hls = null
    let stallTimer = null
    const src = proxied(channel.stream)

    // If nothing decodes within 25s the upstream is likely off-air.
    stallTimer = setTimeout(() => {
      if (videoRef.current && videoRef.current.readyState < 2) {
        setState('offline')
      }
    }, 25000)

    const clearStall = () => clearTimeout(stallTimer)

    const start = () => {
      if (Hls.isSupported()) {
        hls = new Hls({
          // Live radio/TV via a single worker hop — keep buffering lean so the
          // first frame lands fast on Malaysian mobile data.
          lowLatencyMode: false,
          enableWorker: true,
          backBufferLength: 30,
          maxBufferLength: 20,
          manifestLoadingTimeOut: 20000,
          manifestLoadingMaxRetry: 2,
          levelLoadingTimeOut: 20000,
          fragLoadingTimeOut: 30000,
        })
        hls.loadSource(src)
        hls.attachMedia(video)
        hlsRef.current = hls

        hls.on(Hls.Events.MANIFEST_PARSED, (_, data) => {
          setLevels(data.levels.map((l) => l.height).filter(Boolean))
          video.play().catch(() => {
            /* autoplay blocked — user presses play */
          })
        })
        hls.on(Hls.Events.LEVEL_SWITCHED, () => {
          if (hls.autoLevelEnabled) setCurrentLevel(-1)
        })
        hls.on(Hls.Events.ERROR, (_, data) => {
          if (!data.fatal) return
          if (data.type === Hls.ErrorTypes.NETWORK_ERROR) {
            hls.startLoad()
          } else if (data.type === Hls.ErrorTypes.MEDIA_ERROR) {
            hls.recoverMediaError()
          } else {
            setState('error')
            onError?.(data.details)
            hls.destroy()
          }
        })
      } else if (video.canPlayType('application/vnd.apple.mpegurl')) {
        // Safari / iOS native HLS
        video.src = src
        video.play().catch(() => {})
      } else {
        setState('error')
      }
    }

    start()

    const onPlaying = () => {
      setState('playing')
      clearStall()
    }
    const onWaiting = () => setState((s) => (s === 'error' || s === 'offline' ? s : 'loading'))
    video.addEventListener('playing', onPlaying)
    video.addEventListener('waiting', onWaiting)

    return () => {
      clearTimeout(stallTimer)
      video.removeEventListener('playing', onPlaying)
      video.removeEventListener('waiting', onWaiting)
      if (hls) hls.destroy()
      hlsRef.current = null
      video.removeAttribute('src')
    }
  }, [channel?.stream, onError])

  const pickLevel = (i) => {
    setCurrentLevel(i)
    if (hlsRef.current) hlsRef.current.currentLevel = i
  }

  return (
    <div className="player">
      <video
        ref={videoRef}
        controls
        playsInline
        muted={muted}
        poster={channel?.logo}
        className="player-video"
      />
      <div className="player-bar">
        <span className={`live-dot ${state === 'playing' ? 'on' : ''}`} />
        <span className="player-live">
          {state === 'playing'
            ? 'LIVE'
            : state === 'loading'
              ? 'Memuatkan…'
              : state === 'offline'
                ? 'Luar talian'
                : 'Ralat'}
        </span>
        {levels.length > 0 && (
          <select
            className="quality"
            value={currentLevel}
            onChange={(e) => pickLevel(+e.target.value)}
            title="Kualiti"
          >
            <option value={-1}>Auto</option>
            {levels.map((h) => (
              <option key={h} value={h}>
                {h}p
              </option>
            ))}
          </select>
        )}
        <button className="mute-btn" onClick={() => setMuted((m) => !m)} title="Bunyi">
          {muted ? '🔇' : '🔊'}
        </button>
        <a
          className="open-official"
          href={channel?.referrer || 'https://rtmklik.rtm.gov.my/'}
          target="_blank"
          rel="noopener noreferrer"
        >
          Sumber ↗
        </a>
      </div>
      {state === 'error' && (
        <div className="player-error">
          <p>Siaran tidak dapat dimuatkan.</p>
          <button className="btn" onClick={() => window.location.reload()}>
            Cuba lagi
          </button>
        </div>
      )}
      {state === 'offline' && (
        <div className="player-error">
          <p>
            ⚠️ <strong>Siaran ini sedang di luar talian.</strong>
            <br />
            Penyiarnya tidak memancarkan segmen video buat masa ini. Coba lagi nanti, atau tonton
            di laman rasmi RTM.
          </p>
          <a
            className="btn primary"
            href="https://rtmklik.rtm.gov.my/"
            target="_blank"
            rel="noopener noreferrer"
          >
            ▶ RTMKlik ↗
          </a>
        </div>
      )}
    </div>
  )
}
