// Stay within this Pages project. Never store account data, credentials or API responses.
const root = new URL(self.registration.scope)
const cacheName = 'rusege-static-v1-' + root.pathname
const home = new URL('./',root).href
self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(cacheName)
    const response = await fetch(home,{cache:'reload'})
    if (!response.ok || response.redirected) throw Error('Unavailable entry point')
    const html = await response.clone().text()
    // First visit loads the shell before this worker controls the page.
    const files = [...html.matchAll(/(?:src|href)="(\.\/assets\/[\w.-]+\.(?:js|css))"/g)]
    await cache.addAll(files.map(match => new URL(match[1],root).href))
    await cache.put(home,response)
  })())
})
self.addEventListener('activate', event => {
  event.waitUntil(self.clients.claim())
})
self.addEventListener('fetch', event => {
  const request = event.request
  const url = new URL(request.url)
  if (request.method !== 'GET' || url.origin !== root.origin || !url.pathname.startsWith(root.pathname)) return
  const path = url.pathname.slice(root.pathname.length)
  if (request.mode === 'navigate' && (path === '' || path === 'index.html')) {
    // Always try Pages first. Keep only a clean public entry point for network outages.
    event.respondWith((async () => {
      const cache = await caches.open(cacheName).catch(()=>null)
      if (!cache) return fetch(request)
      try {
        const response = await fetch(request)
        if (response.ok && !url.search && !response.redirected) await cache.put(home,response.clone()).catch(()=>{})
        return response
      } catch {
        return (await cache.match(home)) || Response.error()
      }
    })())
  } else if (!url.search && /^assets\/[\w.-]+-[\w-]{8}\.(js|css|woff2|svg)$/.test(path)) {
    event.respondWith((async () => {
      const cache = await caches.open(cacheName).catch(()=>null)
      if (!cache) return fetch(request)
      // Hashed public files are identical across Origin and encoding headers.
      const hit = await cache.match(request,{ignoreVary:true})
      if (hit) return hit
      const response = await fetch(request)
      if (response.ok && !response.redirected) await cache.put(request,response.clone()).catch(()=>{})
      return response
    })())
  }
})
