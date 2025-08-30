/**
 * Service Worker for offline caching and performance optimization
 */

const CACHE_NAME = 'olgulve-v1';
const STATIC_CACHE = 'olgulve-static-v1';
const DYNAMIC_CACHE = 'olgulve-dynamic-v1';
const IMAGE_CACHE = 'olgulve-images-v1';

// Static assets to cache on install
const STATIC_ASSETS = [
  '/',
  '/offline.html',
  '/manifest.json',
  '/_next/static/css/app.css',
  '/fonts/inter-var.woff2',
];

// Cache strategies
const CACHE_STRATEGIES = {
  CACHE_FIRST: 'cache-first',
  NETWORK_FIRST: 'network-first',
  CACHE_ONLY: 'cache-only',
  NETWORK_ONLY: 'network-only',
  STALE_WHILE_REVALIDATE: 'stale-while-revalidate',
};

// Route to strategy mapping
const ROUTE_STRATEGIES = {
  '/api/': CACHE_STRATEGIES.NETWORK_FIRST,
  '/_next/static/': CACHE_STRATEGIES.CACHE_FIRST,
  '/_next/image': CACHE_STRATEGIES.STALE_WHILE_REVALIDATE,
  '/images/': CACHE_STRATEGIES.CACHE_FIRST,
  '/fonts/': CACHE_STRATEGIES.CACHE_FIRST,
  '.js': CACHE_STRATEGIES.CACHE_FIRST,
  '.css': CACHE_STRATEGIES.CACHE_FIRST,
  '.woff': CACHE_STRATEGIES.CACHE_FIRST,
  '.woff2': CACHE_STRATEGIES.CACHE_FIRST,
  '.jpg': CACHE_STRATEGIES.STALE_WHILE_REVALIDATE,
  '.jpeg': CACHE_STRATEGIES.STALE_WHILE_REVALIDATE,
  '.png': CACHE_STRATEGIES.STALE_WHILE_REVALIDATE,
  '.webp': CACHE_STRATEGIES.STALE_WHILE_REVALIDATE,
  '.avif': CACHE_STRATEGIES.STALE_WHILE_REVALIDATE,
};

// Install event - cache static assets
self.addEventListener('install', (event) => {
  console.log('[ServiceWorker] Installing...');
  
  event.waitUntil(
    caches.open(STATIC_CACHE).then((cache) => {
      console.log('[ServiceWorker] Caching static assets');
      return cache.addAll(STATIC_ASSETS.filter(asset => {
        // Only cache assets that exist
        return fetch(asset, { method: 'HEAD' })
          .then(() => true)
          .catch(() => false);
      }));
    }).then(() => {
      console.log('[ServiceWorker] Skip waiting');
      return self.skipWaiting();
    })
  );
});

// Activate event - clean up old caches
self.addEventListener('activate', (event) => {
  console.log('[ServiceWorker] Activating...');
  
  event.waitUntil(
    caches.keys().then((cacheNames) => {
      return Promise.all(
        cacheNames
          .filter((cacheName) => {
            return cacheName.startsWith('olgulve-') && 
                   cacheName !== CACHE_NAME &&
                   cacheName !== STATIC_CACHE &&
                   cacheName !== DYNAMIC_CACHE &&
                   cacheName !== IMAGE_CACHE;
          })
          .map((cacheName) => {
            console.log('[ServiceWorker] Deleting old cache:', cacheName);
            return caches.delete(cacheName);
          })
      );
    }).then(() => {
      console.log('[ServiceWorker] Claiming clients');
      return self.clients.claim();
    })
  );
});

// Fetch event - implement caching strategies
self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);

  // Skip non-GET requests
  if (request.method !== 'GET') {
    return;
  }

  // Skip Chrome extensions
  if (url.protocol === 'chrome-extension:') {
    return;
  }

  // Determine strategy based on URL
  const strategy = getStrategy(url.pathname);

  event.respondWith(
    handleRequest(request, strategy)
      .catch(() => {
        // Fallback to offline page for navigation requests
        if (request.mode === 'navigate') {
          return caches.match('/offline.html');
        }
        return new Response('Offline', { status: 503 });
      })
  );
});

// Get caching strategy for a URL
function getStrategy(pathname) {
  for (const [pattern, strategy] of Object.entries(ROUTE_STRATEGIES)) {
    if (pathname.includes(pattern) || pathname.endsWith(pattern)) {
      return strategy;
    }
  }
  return CACHE_STRATEGIES.NETWORK_FIRST;
}

// Handle request based on strategy
async function handleRequest(request, strategy) {
  switch (strategy) {
    case CACHE_STRATEGIES.CACHE_FIRST:
      return cacheFirst(request);
    case CACHE_STRATEGIES.NETWORK_FIRST:
      return networkFirst(request);
    case CACHE_STRATEGIES.CACHE_ONLY:
      return cacheOnly(request);
    case CACHE_STRATEGIES.NETWORK_ONLY:
      return networkOnly(request);
    case CACHE_STRATEGIES.STALE_WHILE_REVALIDATE:
      return staleWhileRevalidate(request);
    default:
      return networkFirst(request);
  }
}

// Cache-first strategy
async function cacheFirst(request) {
  const cached = await caches.match(request);
  if (cached) {
    return cached;
  }

  const response = await fetch(request);
  if (response.ok) {
    const cache = await getCacheForRequest(request);
    cache.put(request, response.clone());
  }
  return response;
}

// Network-first strategy
async function networkFirst(request) {
  try {
    const response = await fetch(request);
    if (response.ok) {
      const cache = await getCacheForRequest(request);
      cache.put(request, response.clone());
    }
    return response;
  } catch (error) {
    const cached = await caches.match(request);
    if (cached) {
      return cached;
    }
    throw error;
  }
}

// Cache-only strategy
async function cacheOnly(request) {
  const cached = await caches.match(request);
  if (cached) {
    return cached;
  }
  return new Response('Not found in cache', { status: 404 });
}

// Network-only strategy
async function networkOnly(request) {
  return fetch(request);
}

// Stale-while-revalidate strategy
async function staleWhileRevalidate(request) {
  const cached = await caches.match(request);
  
  const fetchPromise = fetch(request).then((response) => {
    if (response.ok) {
      getCacheForRequest(request).then((cache) => {
        cache.put(request, response.clone());
      });
    }
    return response;
  });

  return cached || fetchPromise;
}

// Get appropriate cache for request type
async function getCacheForRequest(request) {
  const url = new URL(request.url);
  
  if (url.pathname.match(/\.(jpg|jpeg|png|gif|webp|avif|svg)$/i)) {
    return caches.open(IMAGE_CACHE);
  }
  
  if (url.pathname.includes('/_next/static/') || 
      url.pathname.match(/\.(js|css|woff|woff2)$/i)) {
    return caches.open(STATIC_CACHE);
  }
  
  return caches.open(DYNAMIC_CACHE);
}

// Message event - handle messages from clients
self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
  
  if (event.data && event.data.type === 'CACHE_URLS') {
    const urls = event.data.urls || [];
    caches.open(DYNAMIC_CACHE).then((cache) => {
      cache.addAll(urls);
    });
  }
  
  if (event.data && event.data.type === 'CLEAR_CACHE') {
    caches.keys().then((cacheNames) => {
      cacheNames.forEach((cacheName) => {
        if (cacheName.startsWith('olgulve-')) {
          caches.delete(cacheName);
        }
      });
    });
  }
});

// Background sync for offline actions
self.addEventListener('sync', (event) => {
  if (event.tag === 'sync-projects') {
    event.waitUntil(syncProjects());
  }
});

async function syncProjects() {
  // Sync offline changes when back online
  console.log('[ServiceWorker] Syncing projects...');
  // Implementation depends on your offline storage strategy
}

// Push notifications (if needed)
self.addEventListener('push', (event) => {
  const options = {
    body: event.data ? event.data.text() : 'New update available',
    icon: '/icon-192x192.png',
    badge: '/badge-72x72.png',
    vibrate: [100, 50, 100],
    data: {
      dateOfArrival: Date.now(),
      primaryKey: 1
    },
    actions: [
      {
        action: 'explore',
        title: 'View',
        icon: '/images/checkmark.png'
      },
      {
        action: 'close',
        title: 'Close',
        icon: '/images/xmark.png'
      },
    ]
  };

  event.waitUntil(
    self.registration.showNotification('OL Gulve', options)
  );
});