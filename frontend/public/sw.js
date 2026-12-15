// Minimal service worker: makes the game installable ("Add to Home Screen").
// It never caches API or socket traffic, so game state is always live.
self.addEventListener("install", (e) => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", () => {});
