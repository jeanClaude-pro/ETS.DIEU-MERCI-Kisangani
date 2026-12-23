// Off switch for the former offline mode. Tills that installed the old
// service worker fetch this file as its update: once applied (from the
// "Mettre à jour" message, or when every window is closed) it erases the
// cached application and unregisters itself, so pages always come from the
// network. Keep this file published: a till may reconnect months later.
self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "SKIP_WAITING") self.skipWaiting();
});
self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.map((key) => caches.delete(key)));
    await self.registration.unregister();
  })());
});
