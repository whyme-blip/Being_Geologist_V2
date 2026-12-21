// =========================================================
// VERSION DEFINITION (Bumped to v3.10 for geo voice dictionary, GPS staleness/wake refresh & track freshness)
// =========================================================
const APP_VERSION = 'v3.10';
const CACHE_NAME = `geologger-app-${APP_VERSION}`;
const TILE_CACHE_NAME = 'geologger-osm-tiles-v1'; // Preserved across app shell bumps

// App shell and core offline dependencies
const STATIC_ASSETS = [
  './',
  './index.html',
  './manifest.json',
  `./geo_dictionary.js?v=${APP_VERSION}`,
  `./geopdf-engine.js?v=${APP_VERSION}`,
  `./vector-digitizer.js?v=${APP_VERSION}`,
  `./app.js?v=${APP_VERSION}`,
  './icon-192.png',
  './icon-512.png',
  // Leaflet & Icons
  'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css',
  'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js',
  'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png',
  'https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png',
  // Rotated Quad Overlay for GeoPDF
  'https://unpkg.com/leaflet-imageoverlay-rotated@0.2.0/Leaflet.ImageOverlay.Rotated.js',
  // Leaflet.draw for Vector Digitizing (Polylines & Polygons)
  'https://unpkg.com/leaflet-draw@1.0.4/dist/leaflet.draw.css',
  'https://unpkg.com/leaflet-draw@1.0.4/dist/leaflet.draw.js',
  // JSZip & shp-write for Offline KMZ and Zipped Shapefile (.shp) Export
  'https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js',
  'https://unpkg.com/@mapbox/shp-write@0.4.3/shpwrite.js',
  // Zlib Decompression for compressed GeoPDF /VP and /GPTS streams
  'https://cdnjs.cloudflare.com/ajax/libs/pako/2.1.0/pako.min.js',
  // GeoPDF Engine (PDF.js + Worker)
  'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js',
  'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js',
  // GeoTIFF & Reprojection Engine
  'https://cdnjs.cloudflare.com/ajax/libs/proj4js/2.9.2/proj4.js',
  'https://unpkg.com/georaster',
  'https://unpkg.com/georaster-layer-for-leaflet'
];

// 1. INSTALL: Pre-cache static shell & force immediate activation
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      console.log(`[SW] Pre-caching static app shell for version ${APP_VERSION}`);
      return cache.addAll(STATIC_ASSETS);
    })
  );
  self.skipWaiting();
});

// 2. ACTIVATE: Purge previous version app caches while preserving offline map tiles
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => {
      return Promise.all(
        keys.map((key) => {
          if (key !== CACHE_NAME && key !== TILE_CACHE_NAME) {
            console.log(`[SW] Purging outdated cache: ${key}`);
            return caches.delete(key);
          }
        })
      );
    })
  );
  self.clients.claim();
});

// 3. FETCH: Strategy Routing
self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);

  // 0. Bypass SW entirely for Supabase telemetry & any non-GET requests (POST/PATCH/DELETE)
  if (event.request.method !== 'GET' || url.hostname.includes('supabase.co')) {
    return;
  }

  // A. Map Tiles (OSM, OpenTopoMap, Esri Satellite): Cache-First, network fallback, cache on fetch
  if (
    url.hostname.includes('tile.openstreetmap.org') ||
    url.hostname.includes('tile.opentopomap.org') ||
    url.hostname.includes('server.arcgisonline.com')
  ) {
    event.respondWith(
      caches.open(TILE_CACHE_NAME).then(async (cache) => {
        const cachedTile = await cache.match(event.request);
        if (cachedTile) return cachedTile;

        try {
          const networkResponse = await fetch(event.request);
          if (networkResponse && networkResponse.ok) {
            cache.put(event.request, networkResponse.clone());
          }
          return networkResponse;
        } catch (err) {
          return new Response('', { status: 404, statusText: 'Tile Offline Unavailable' });
        }
      })
    );
    return;
  }

  // B. Navigation / HTML: Network-First, Cache fallback (Ensures latest code online, offline durability)
  if (event.request.mode === 'navigate' || url.pathname.endsWith('.html') || url.pathname === '/') {
    event.respondWith(
      fetch(event.request)
        .then((networkResponse) => {
          if (networkResponse && networkResponse.status === 200) {
            const responseClone = networkResponse.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, responseClone));
          }
          return networkResponse;
        })
        .catch(() => caches.match(event.request) || caches.match('./index.html'))
    );
    return;
  }

  // C. Static Assets & App JS: Cache-First, Network Fallback
  event.respondWith(
    caches.match(event.request, { ignoreSearch: false }).then((cachedResponse) => {
      if (cachedResponse) return cachedResponse;

      return fetch(event.request).then((networkResponse) => {
        if (networkResponse && networkResponse.status === 200 && event.request.method === 'GET') {
          const responseClone = networkResponse.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, responseClone));
        }
        return networkResponse;
      });
    })
  );
});
