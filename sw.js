const CACHE_NAME = 'task-timer-v122-r4';
const AUDIO_CACHE_NAME = 'task-timer-audio-v1';
const ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './apple-touch-icon.png',
  './icon-192.png',
  './icon-512.png'
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE_NAME).then((c) => c.addAll(ASSETS)));
  self.skipWaiting();
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((k) => k !== CACHE_NAME && k !== AUDIO_CACHE_NAME)
          .map((k) => caches.delete(k))
      )
    )
  );
  self.clients.claim();
});

async function respondAudioWithRange(request) {
  const cache = await caches.open(AUDIO_CACHE_NAME);
  const cacheKey = new Request(request.url, { method: 'GET' });
  let fullRes = await cache.match(cacheKey);
  if (!fullRes) {
    const netRes = await fetch(request.url);
    if (netRes && netRes.ok && netRes.status === 200) {
      try {
        await cache.put(cacheKey, netRes.clone());
      } catch (err) {}
    }
    fullRes = netRes;
  }
  const rangeHeader = request.headers.get('range');
  if (!rangeHeader || !fullRes || !fullRes.ok) {
    return fullRes;
  }
  const buf = await fullRes.arrayBuffer();
  const total = buf.byteLength;
  const match = /bytes=(\d*)-(\d*)/.exec(rangeHeader);
  if (!match) {
    return new Response(buf, {
      status: 200,
      headers: {
        'Content-Type': fullRes.headers.get('Content-Type') || 'audio/mp4',
        'Content-Length': String(total),
        'Accept-Ranges': 'bytes'
      }
    });
  }
  let start = match[1] ? parseInt(match[1], 10) : 0;
  let end = match[2] ? parseInt(match[2], 10) : total - 1;
  if (Number.isNaN(start) || start < 0) start = 0;
  if (Number.isNaN(end) || end >= total) end = total - 1;
  if (start > end || start >= total) {
    return new Response(null, {
      status: 416,
      statusText: 'Range Not Satisfiable',
      headers: { 'Content-Range': 'bytes */' + total }
    });
  }
  const sliced = buf.slice(start, end + 1);
  return new Response(sliced, {
    status: 206,
    statusText: 'Partial Content',
    headers: {
      'Content-Type': fullRes.headers.get('Content-Type') || 'audio/mp4',
      'Content-Range': 'bytes ' + start + '-' + end + '/' + total,
      'Content-Length': String(sliced.byteLength),
      'Accept-Ranges': 'bytes'
    }
  });
}

self.addEventListener('fetch', (e) => {
  if (!e.request || e.request.method !== 'GET') return;
  const url = e.request.url || '';
  if (url.indexOf('script.google.com') !== -1 || url.indexOf('script.googleusercontent.com') !== -1) {
    return;
  }
  const isAudio = url.indexOf('/audio/') !== -1 && url.indexOf('.m4a') !== -1;
  if (isAudio) {
    e.respondWith(respondAudioWithRange(e.request));
    return;
  }
  const isNav = e.request.mode === 'navigate' || url.endsWith('/') || url.indexOf('index.html') !== -1;
  if (isNav) {
    e.respondWith(
      caches.match('./index.html').then((cached) => {
        const netFetch = fetch(e.request)
          .then((res) => {
            if (res && res.ok) {
              const copy = res.clone();
              caches.open(CACHE_NAME).then((c) => c.put('./index.html', copy));
            }
            return res;
          })
          .catch(() => cached);
        return cached || netFetch;
      })
    );
    return;
  }
  e.respondWith(
    caches.match(e.request).then((cached) => cached || fetch(e.request))
  );
});
