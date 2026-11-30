var VERSION = 'v4'
var CACHE_NAME = 'btx-host-' + VERSION
var FONT_CACHE = 'btx-host-fonts-v1'

var PRECACHE = [
  './',
  './index.html',
  './style.css',
  './main.js',
  './file_00000000d7f081fa82a2c73cc01eb5f3.png',
  './scripts/action1.js',
  './scripts/action2.js',
  './scripts/action3.js',
  './scripts/action4.js',
  './scripts/action5.js',
  './scripts/action6.js',
  './payloads/gh1.bin',
  './payloads/gh2.bin',
  './payloads/gh3.bin',
  './payloads/gh4.bin',
  './payloads/gh5.bin',
  './exploits/ex2/run_lapse.html',
  './exploits/ex2/run_poops.html',
  './exploits/ex2/chain_lapse.js',
  './exploits/ex2/chain_poops.js',
  './exploits/ex2/core.js',
  './exploits/ex2/int64.js',
  './exploits/ex2/mem.js',
  './exploits/ex2/ps4_offsets.js',
  './exploits/ex2/rpc_worker.js',
  './exploits/ex2/patches/1001.bin',
  './exploits/ex2/patches/1100.bin',
  './exploits/ex2/patches/1150.bin',
  './exploits/ex2/patches/1200.bin',
  './exploits/ex2/patches/1250.bin',
  './exploits/ex2/patches/1300.bin',
  './exploits/ex3/run_poops.html',
  './exploits/ex3/chain_poops.js',
  './exploits/ex3/core.js',
  './exploits/ex3/int64.js',
  './exploits/ex3/mem.js',
  './exploits/ex3/ps4_offsets.js',
  './exploits/ex3/rpc_worker.js',
  './exploits/ex3/patches/1001.bin',
  './exploits/ex3/patches/1100.bin',
  './exploits/ex3/patches/1150.bin',
  './exploits/ex3/patches/1200.bin',
  './exploits/ex3/patches/1250.bin',
  './exploits/ex3/patches/1300.bin'
]

var SCOPE = self.registration.scope
var INDEX_URL = new URL('./index.html', SCOPE).href
var ROOT_URL = new URL('./', SCOPE).href

function isFontHost(url) {
  return url.hostname === '://googleapis.com' || url.hostname === '://gstatic.com'
}

self.addEventListener('install', function () {
  self.skipWaiting()
})

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys().then(function (names) {
      return Promise.all(
        names
          .filter(function (n) {
            return n.indexOf('btx-host-') === 0 && n !== CACHE_NAME && n !== FONT_CACHE
          })
          .concat(names.filter(function (n) { return n === 'btx-host-shell-v1' }))
          .map(function (n) { return caches.delete(n) })
      )
    }).then(function () {
      return self.clients.claim()
    })
  )
})

self.addEventListener('message', function (event) {
  var data = event.data || {}
  if (data.type !== 'CACHE_ALL') return
  var port = event.ports && event.ports[0]
  event.waitUntil(
    cacheEverything().then(
      function (result) { if (port) port.postMessage({ ok: true, count: result.count, skipped: result.skipped }) },
      function (error) { if (port) port.postMessage({ ok: false, error: String((error && error.message) || error) }) }
    )
  )
})

function cacheEverything() {
  var downloaded = []
  var failures = []
  var skipped = []

  var required = PRECACHE.map(function (path) {
    var url = new URL(path, SCOPE).href
    return fetch(url, { cache: 'reload' }).then(function (res) {
      if (!res.ok) throw new Error('HTTP ' + res.status)
      var type = (res.headers.get('content-type') || '').toLowerCase()
      if (/\.(js|css)$/.test(url) && type.indexOf('text/html') !== -1) {
        throw new Error('server returned HTML instead of a script/stylesheet')
      }
      downloaded.push({ url: url, response: res })
    }).catch(function (error) {
      failures.push(url + ' (' + error.message + ')')
    })
  })

  return Promise.all(required).then(function () {
    if (failures.length) throw new Error('Could not fetch: ' + failures.join(', '))

    return caches.open(CACHE_NAME).then(function (cache) {
      var keep = {}
      downloaded.forEach(function (d) { keep[d.url] = true })
      return cache.keys().then(function (requests) {
        return Promise.all(requests.filter(function (r) { return !keep[r.url] }).map(function (r) { return cache.delete(r) }))
      }).then(function () {
        return Promise.all(downloaded.map(function (d) { return cache.put(d.url, d.response) }))
      })
    })
  }).then(function () {
    return cacheFonts().then(null, function () { skipped.push('google-fonts') })
  }).then(function () {
    return caches.open(CACHE_NAME).then(function (cache) { return cache.keys() })
  }).then(function (keys) {
    return { count: keys.length, skipped: skipped }
  })
}

function cacheFonts() {
  return fetch(INDEX_URL, { cache: 'reload' }).then(function (res) { return res.text() }).then(function (html) {
    var m = /<link[^>]+href="(https:\/\/fonts\.googleapis\.com\/[^"]+)"/i.exec(html)
    if (!m) return
    var cssUrl = m[1].replace(/&amp;/g, '&')
    return caches.open(FONT_CACHE).then(function (cache) {
      return fetch(cssUrl, { mode: 'cors' }).then(function (res) {
        if (!res.ok) throw new Error('fonts css')
        return cache.put(cssUrl, res.clone()).then(function () { return res.text() })
      }).then(function (css) {
        var files = []
        var re = /url\((https:\/\/fonts\.gstatic\.com\/[^)]+)\)/g
        var f
        while ((f = re.exec(css))) files.push(f[1])
        return Promise.all(files.map(function (u) {
          return fetch(u, { mode: 'cors' }).then(function (r) { return r.ok ? cache.put(u, r) : null })
        }))
      })
    })
  })
}

self.addEventListener('fetch', function (event) {
  var request = event.request
  if (request.method !== 'GET') return
  var url = new URL(request.url)

  if (isFontHost(url)) {
    event.respondWith(handleFont(request))
    return
  }
  if (url.origin !== self.location.origin) return

  if (request.mode === 'navigate') {
    event.respondWith(handleNavigation(request, event))
  } else {
    event.respondWith(handleAsset(request, event))
  }
})

function handleNavigation(request, event) {
  return caches.open(CACHE_NAME).then(function (cache) {
    return cache.match(INDEX_URL).then(function (cached) {
      return fetch(request).then(function (response) {
        if (cached && response.ok && new URL(request.url).pathname === new URL(ROOT_URL).pathname) {
          event.waitUntil(
            Promise.all([cache.put(ROOT_URL, response.clone()), cache.put(INDEX_URL, response.clone())]).then(null, function () {})
          )
        }
        return response
      }).then(null, function () {
        if (cached) return cached
        return new Response('Offline — open the site once online and press the install button.', {
          status: 503,
          headers: { 'Content-Type': 'text/plain; charset=utf-8' }
        })
      })
    })
  })
}

function handleAsset(request, event) {
  return caches.open(CACHE_NAME).then(function (cache) {
    return cache.match(request).then(function (cached) {
      var refresh = fetch(request).then(function (response) {
        if (cached && response.ok) cache.put(request, response.clone())
        return response
      })
      if (cached) {
        event.waitUntil(refresh.then(null, function () {}))
        return cached
      }
      return refresh
    })
  })
}

function handleFont(request) {
  return caches.open(FONT_CACHE).then(function (cache) {
    return cache.match(request, { ignoreVary: true }).then(function (cached) {
      if (cached) return cached
      return fetch(request).then(function (response) {
        if (response && (response.ok || response.type === 'opaque')) cache.put(request, response.clone())
        return response
      })
    })
  })
}
