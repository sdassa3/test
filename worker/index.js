// Stream proxy Worker.
//
// RTM's CloudFront rejects requests that carry no Referer (browser fetches can't
// set one cross-origin), and Media Prima's CDN blocks cross-origin media entirely.
// This worker forwards the request with the required headers and adds permissive
// CORS so hls.js can play it. Playlists have their segment URLs rewritten to come
// back through this same proxy, so downloads stay homed here too.
//
// Usage:  /proxy?u=<encoded upstream url>

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'

// Hosts we are willing to fetch for — keeps the worker from being used as an
// open proxy for arbitrary traffic.
const ALLOWED_HOSTS = [
  'd25tgymtnqzu8s.cloudfront.net',
  'd30aylox5wvifh.cloudfront.net',
  'tonton-live-ssai.akamaized.net',
  'tonton-live-switch-ssar.akamaized.net',
  'live-xtra-sg1.global.ssl.fastly.net',
  'live-sg1.global.ssl.fastly.net',
  'awanitv.akamaized.net',
  '172048-castr.akamaized.net',
  'stream2.smg.my',
  '222861.global.ssl.fastly.net',
  'edge.vediostream.com',
]

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
  'Access-Control-Allow-Headers': '*',
  'Access-Control-Expose-Headers': 'Content-Type, Content-Length',
  'Access-Control-Max-Age': '86400',
}

function corsify(res) {
  const out = new Response(res.body, res)
  for (const [k, v] of Object.entries(CORS)) out.headers.set(k, v)
  return out
}

function isAllowed(host) {
  return ALLOWED_HOSTS.some((h) => host === h || host.endsWith(`.${h}`))
}

// Point an absolute or relative upstream URL at this proxy.
function toProxy(pathOrUrl, upstream) {
  const abs = new URL(pathOrUrl, upstream)
  if (!isAllowed(abs.hostname)) return abs.toString()
  // encodeURIComponent handles ?id=N correctly; the earlier version pushed the
  // already-resolved URL through a second encode, which broke segment paths.
  return `/proxy?u=${encodeURIComponent(abs.toString())}`
}

export default {
  async fetch(request) {
    const url = new URL(request.url)

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS })
    }

    if (url.pathname !== '/proxy') {
      return new Response('Not found', { status: 404, headers: CORS })
    }

    const target = url.searchParams.get('u')
    if (!target) {
      return new Response('Missing ?u= parameter', { status: 400, headers: CORS })
    }

    let upstream
    try {
      upstream = new URL(target)
    } catch {
      return new Response('Malformed URL', { status: 400, headers: CORS })
    }

    if (upstream.protocol !== 'https:' || !isAllowed(upstream.hostname)) {
      return new Response(`Host not allowed: ${upstream.hostname}`, { status: 403, headers: CORS })
    }

    // Forward the bytes the player asked for plus anything else we saw.
    const upstreamReq = new Request(upstream.toString(), {
      method: request.method,
      headers: {
        'User-Agent': UA,
        Referer: 'https://rtmklik.rtm.gov.my/',
        Origin: 'https://rtmklik.rtm.gov.my',
        Accept: '*/*',
      },
      redirect: 'follow',
    })

    let res
    try {
      res = await fetch(upstreamReq)
    } catch (e) {
      return new Response(`Upstream fetch failed: ${e.message}`, { status: 502, headers: CORS })
    }

    if (!res.ok) {
      return new Response(`Upstream returned ${res.status}`, { status: res.status, headers: CORS })
    }

    const type = res.headers.get('Content-Type') || ''
    const isPlaylist =
      type.includes('mpegurl') || upstream.pathname.endsWith('.m3u8')

    if (isPlaylist) {
      // Rewrite every URI line (segments, keys, nested playlists) to route back
      // through this proxy, otherwise the browser hits the CDN directly and 403s.
      const text = await res.text()

      // Some RTM channels advertise variants that 404 (their encoder drops the
      // lower rungs). Probe the advertised variants and keep only live ones, so
      // hls.js never latches onto a dead rung.
      if (text.includes('#EXT-X-STREAM-INF')) {
        const lines = text.split('\n')
        const kept = []
        let pendingInf = null
        for (const line of lines) {
          if (line.startsWith('#EXT-X-STREAM-INF')) {
            pendingInf = line
            continue
          }
          if (!line.trim() || line.startsWith('#')) {
            if (!pendingInf) kept.push(line)
            continue
          }
          const childUrl = toProxy(line.trim(), upstream)
          let alive = false
          try {
            const probe = await fetch(new URL(line.trim(), upstream).toString(), {
              headers: { 'User-Agent': UA, Referer: 'https://rtmklik.rtm.gov.my/' },
            })
            alive = probe.ok
            // Drain so the connection frees for the real request.
            await probe.body?.cancel()
          } catch {
            alive = false
          }
          if (alive) {
            kept.push(pendingInf, childUrl)
          }
          pendingInf = null
        }
        // If every variant probed dead, keep the original list rather than
        // shipping an empty master playlist.
        const out = kept.some((l) => l.startsWith('#EXT-X-STREAM-INF'))
          ? kept.filter((l) => l !== undefined).join('\n')
          : text
        return new Response(out, {
          status: 200,
          headers: {
            ...CORS,
            'Content-Type': 'application/vnd.apple.mpegurl',
            'Cache-Control': 'no-store',
          },
        })
      }

      const rewritten = text
        .split('\n')
        .map((line) => {
          const t = line.trim()
          if (!t) return line
          if (t.startsWith('#')) {
            // Rewrite URI="..." attributes inside tags (EXT-X-KEY, EXT-X-MEDIA…)
            return line.replace(/URI="([^"]+)"/g, (_, u) => `URI="${toProxy(u, upstream)}"`)
          }
          return toProxy(t, upstream)
        })
        .join('\n')

      return new Response(rewritten, {
        status: 200,
        headers: {
          ...CORS,
          'Content-Type': 'application/vnd.apple.mpegurl',
          'Cache-Control': 'no-store',
        },
      })
    }

    // Media segments: stream straight through untouched.
    return corsify(
      new Response(res.body, {
        status: res.status,
        headers: {
          'Content-Type': type || 'video/mp2t',
          'Cache-Control': 'public, max-age=60',
        },
      }),
    )
  },
}
