const VERSION = "84c73a65b04f6734caa8";
const FILES = [["app.webmanifest","sha256-XDJwTiOvcLJYBgGC8CkTVeRZD2bnBRqdQaaeiO5KpmY="],["art/cast.webp","sha256-Y6o4vc8h/B3toNqZWKc5GTMI9GOoxv3/fhptjRzb9dQ="],["art/cover.webp","sha256-ujyBTJZTATmbsehzVmHOQh9F86YdJA0LMCSJPyMxlbk="],["art/field0.webp","sha256-zXygxyHQASou67bPz5BJrMBRsmrXSJIOD2ZjD47SDO0="],["art/field1.webp","sha256-KIANkrA0f9+vV8FYEsttzeZMD7fcVDBE557djMc+PD0="],["art/field2.webp","sha256-G9b3ZWgXMDVIrgiv5dp2z1IjjdPxzzaYC/5xFG1wZA8="],["art/items.webp","sha256-tugYjdmRLB0gLjy5Q4xVQ9FwHOtXUHajKcgmAUdO9sk="],["art/logo.webp","sha256-DpYtcCUX/P7MhrlsNzv2CK7FwbzB6gwAGpL2PBkNO2Y="],["art/world.webp","sha256-q/lXgg9qXlqRPT0GmHy5b5lYFw83r4e3GXk8zU+Ct9s="],["assets/index-FeFHgPfO.css","sha256-K2mB7Mf7Ba3YYTvEpoJiae0AziT7zBMNFrHjKGUH/6g="],["assets/index-oYre-cTj.js","sha256-j88kcVCgPQxJaBv2IQWLLsJJJCjHeqSM8vAajImb3iw="],["course.example.json","sha256-sfy9XEagb8Eb+qoeapc10PZg9+xT9qFJALY8YLooEYA="],["index.html","sha256-6oTPuZWoxKbhK19WkAjopHCJfQEJHInvtysn7+LeNHM="],["sprout.svg","sha256-xB6Z8NCN4zE6vtkrFTyEwibfX18NxPfXhmx78kPObTM="]];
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
