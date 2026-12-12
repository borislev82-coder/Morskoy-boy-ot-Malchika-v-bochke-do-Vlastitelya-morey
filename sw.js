const cachePrefix = 'captain-battleship:' + self.registration.scope + ':';
const CACHE_NAME = cachePrefix + 'v26.2.1';
const ASSETS = [
  './', './index.html', './rules.js', './music-library.js', './room.js', './profile.js', './account-client.js', './algebra.js', './manifest.json',
  './algebra-bank.js', './algebra-visual.js',
  './special.js', './special-view.js', './special-boar.js', './special-boar-animation.js', './sector-editor.js',
  './special.css', './assets/special/boar-mesh.js', './assets/special/morskoy-khryak.glb',
  './assets/cabin.webp',
  './assets/icons/sea-boar-32.png', './assets/icons/sea-boar-192.png', './assets/icons/sea-boar-512.png',
  './assets/icons/crew-portraits.webp', './assets/icons/fleet-17-portraits.webp', './assets/icons/fleet-18-portraits.webp',
  './assets/icons/fleet-17-crew-portraits.webp', './assets/icons/fleet-18-women-portraits.webp',
  './assets/icons/pirate-portraits.webp',
  './assets/tracks/day.mp3', './assets/tracks/night.mp3',
  './fleet-materials.js', './scene3d.js', './fleet-view.js', './board-view.js', './aquatoria-effects.js',
  './assets/fleet3d/albedo.png', './assets/fleet3d/surface.png', './assets/fleet3d/ocean.jpg', './assets/fleet3d/fog.webp', './assets/fleet3d/reference.webp'
].map(asset => new URL(asset, self.registration.scope).href);

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE_NAME).then(cache => cache.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys
    .filter(key => key.startsWith(cachePrefix) && key !== CACHE_NAME)
    .map(key => caches.delete(key))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  url.search = "";
  if (event.request.method !== 'GET' || url.origin !== self.location.origin ||
      !ASSETS.includes(url.href) || event.request.headers.has('range')) return;

  event.respondWith(fetch(event.request).catch(async () => {
    const cache = await caches.open(CACHE_NAME);
    return (await cache.match(url.href)) || Response.error();
  }));
});

