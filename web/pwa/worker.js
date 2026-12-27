// FILES 与 VERSION 由构建时写入。同一来源的其他目录及存档不属于本缓存。
const scope = self.registration.scope;
const prefix = 'wvz:' + scope + ':';
const current = prefix + VERSION;
const files = new Map(FILES.map(([name, integrity]) => [new URL(name, scope).href, integrity]));

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(current);
      try {
        // addAll 为整组写入，每个响应还需通过完整性检查。升级中途断线时旧版仍然可用。
        await cache.addAll(
          [...files].map(
            ([url, integrity]) =>
              new Request(url, { integrity, cache: 'no-cache', redirect: 'error' }),
          ),
        );
      } catch (error) {
        await caches.delete(current);
        throw error;
      }
    })(),
  );
});

self.addEventListener('message', (event) => {
  if (event.data !== 'apply-update') return;
  event.waitUntil(
    (async () => {
      const pages = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      if (pages.some((p) => p.url.startsWith(scope) && p.id !== event.source.id)) {
        event.source.postMessage('close-other-pages');
        return;
      }
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      await self.clients.claim();
      const previous = (await caches.keys()).filter(
        (name) => name.startsWith(prefix) && name !== current,
      );
      // 保留上一完整版本，升级时已在传输的旧请求也能完成。
      await Promise.all(previous.slice(0, -1).map((name) => caches.delete(name)));
    })(),
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  url.search = '';
  if (url.href === scope) url.pathname += 'index.html';
  const integrity = files.get(url.href);
  if (!integrity) return;
  event.respondWith(
    (async () => {
      const cache = await caches.open(current);
      const hit = await cache.match(url.href);
      if (hit) return hit;
      const response = await fetch(url.href, { integrity, redirect: 'error' });
      if (response.ok) await cache.put(url.href, response.clone());
      return response;
    })(),
  );
});
