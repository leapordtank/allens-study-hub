// Android share sheet → Study Hub: park shared files in a cache, then open the Import window.
self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'POST') return;
  const url = new URL(req.url);
  if (!url.pathname.endsWith('/share-target')) return;
  event.respondWith(
    (async () => {
      try {
        const form = await req.formData();
        const cache = await caches.open('share-target');
        let i = 0;
        for (const f of form.getAll('files')) {
          if (typeof f === 'string') continue;
          await cache.put(
            new URL(`./shared/${Date.now()}-${i++}`, self.registration.scope).href,
            new Response(f, { headers: { 'content-type': f.type || 'application/octet-stream', 'x-filename': encodeURIComponent(f.name || 'shared-file') } }),
          );
        }
      } catch (e) {
        // fall through to the app; the Import window will say nothing arrived
      }
      return Response.redirect(new URL('./#/open/shared', self.registration.scope).href, 303);
    })(),
  );
});
