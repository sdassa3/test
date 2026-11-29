// TV Malaysia service worker.
//   /assets/*  → cache-first (Vite hashes filenames; cached copies are immutable)
//   pages      → network-first, cache fallback for offline
//   HLS (.m3u8/.ts) → never cached; live streams must always hit the network
const VERSION = 'v1'
const CACHE = `tvmalaysia-${VERSION}`
const PRECACHE = ['/', '/manifest.json', '/icons/icon-512.png']

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches
      .open(CACHE)
      .then((c) => c.addAll(PRECACHE))
      .then(() => self.skipWaiting()),
  )
})

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  )
})

self.addEventListener('fetch', (e) => {
  const req = e.request
  if (req.method !== 'GET') return
  const url = new URL(req.url)
  if (url.origin !== self.location.origin) return

  // Never intercept video segments or manifests.
  if (/\.(m3u8|ts|mp4|m4s|mpd|aac)$/i.test(url.pathname)) return

  // Hashed build assets: cache-first.
  if (url.pathname.startsWith('/assets/') || url.pathname.startsWith('/logos/')) {
    e.respondWith(
      caches.match(req).then(
        (hit) =>
          hit ||
          fetch(req).then((res) => {
            const copy = res.clone()
            caches.open(CACHE).then((c) => c.put(req, copy))
            return res
          }),
      ),
    )
    return
  }

  // Pages: network-first, fall back to cached shell offline.
  e.respondWith(
    fetch(req)
      .then((res) => {
        const copy = res.clone()
        caches.open(CACHE).then((c) => c.put(req, copy))
        return res
      })
      .catch(() => caches.match(req).then((hit) => hit || caches.match('/'))),
  )
})
