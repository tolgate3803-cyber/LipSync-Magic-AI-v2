/* 건축도면 자동설계 서비스 워커
 * - 앱 껍데기(첫 화면·매니페스트·아이콘)를 캐시해 오프라인에서도 열립니다.
 * - 네트워크 우선: 항상 최신 화면을 먼저 받고, 성공한 정적 파일만 캐시에 갱신합니다.
 * - /api/* 요청은 절대 가로채거나 캐시하지 않습니다. (견적·입찰·결제·통계 등)
 */
const CACHE_NAME = 'blueprint-autosketch-v6';
const APP_SHELL = [
  '/',
  '/manifest.webmanifest',
  '/pwa-192x192.png',
  '/pwa-512x512.png',
  '/pwa-maskable-512x512.png',
  '/apple-touch-icon.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => Promise.all(
        APP_SHELL.map((url) =>
          cache.add(new Request(url, { cache: 'reload' })).catch(() => {})
        )
      ))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  if (event.data === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

function isCacheableStatic(request, url) {
  if (request.method !== 'GET') return false;
  if (url.origin !== self.location.origin) return false;
  // API·관리자·인증 경로는 절대 캐시하지 않음
  if (url.pathname.startsWith('/api/') || url.pathname === '/api') return false;
  if (request.headers.has('range')) return false;
  // 큰 동영상·오디오는 캐시 저장 대상에서 제외 (무료 저장공간·대역폭 보호)
  if (/\.(mp4|webm|m4a|mp3|mov)$/i.test(url.pathname)) return false;
  return true;
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  let url;
  try {
    url = new URL(request.url);
  } catch (e) {
    return;
  }

  // API 요청은 서비스 워커가 손대지 않고 브라우저가 서버로 바로 보냅니다.
  if (url.pathname.startsWith('/api/') || url.pathname === '/api') return;

  // 화면 이동(HTML) 요청: 네트워크 우선, 오프라인이면 캐시한 첫 화면
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((networkResponse) => {
          if (
            networkResponse &&
            networkResponse.ok &&
            url.origin === self.location.origin &&
            (url.pathname === '/' || url.pathname === '/index.html')
          ) {
            const copy = networkResponse.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put('/', copy)).catch(() => {});
          }
          return networkResponse;
        })
        .catch(() => caches.match('/').then((cached) => cached || Response.error()))
    );
    return;
  }

  // 그 밖의 정적 자산: 네트워크 우선, 성공 시 캐시 갱신, 실패 시 캐시 사용
  if (!isCacheableStatic(request, url)) return;

  event.respondWith(
    fetch(request)
      .then((networkResponse) => {
        if (networkResponse && networkResponse.ok && networkResponse.type === 'basic') {
          const copy = networkResponse.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, copy)).catch(() => {});
        }
        return networkResponse;
      })
      .catch(() => caches.match(request).then((cached) => cached || Response.error()))
  );
});
