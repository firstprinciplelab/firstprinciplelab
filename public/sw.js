'use strict';

const VERSION = 'mav-pwa-v1.0.0';
const APP_SHELL = `${VERSION}:app-shell`;
const RUNTIME = `${VERSION}:runtime`;
const API_CACHE = `${VERSION}:api-cache`;
const OFFLINE_URL = '/offline.html';

const APP_SHELL_URLS = [
  OFFLINE_URL,
  '/manifest.json',
  '/assets/js/mav-offline-db.js',
  '/assets/js/mav-offline-api.js',
  '/assets/js/mav-pwa.js',
  '/assets/img/pwa/icon-192.png',
  '/assets/img/pwa/icon-512.png'
];

const SENSITIVE_PREFIXES = [
  '/auth/',
  '/admin/users',
  '/admin/orders/',
  '/admin/order-details'
];

const READ_API_PREFIXES = [
  '/admin/sales/products',
  '/admin/products/datatable',
  '/admin/categories/datatable',
  '/admin/faqs'
];

function sameOrigin(url) {
  return url.origin === self.location.origin;
}

function isSensitive(url) {
  return SENSITIVE_PREFIXES.some((prefix) => url.pathname.startsWith(prefix));
}

function isReadApi(url, request) {
  return request.method === 'GET' && READ_API_PREFIXES.some((prefix) => url.pathname.startsWith(prefix));
}

function isStaticAsset(url, request) {
  if (request.method !== 'GET') return false;
  return url.pathname.startsWith('/assets/') ||
    url.pathname.endsWith('.css') ||
    url.pathname.endsWith('.js') ||
    url.pathname.endsWith('.png') ||
    url.pathname.endsWith('.jpg') ||
    url.pathname.endsWith('.jpeg') ||
    url.pathname.endsWith('.webp') ||
    url.pathname.endsWith('.svg') ||
    url.pathname.endsWith('.woff') ||
    url.pathname.endsWith('.woff2');
}

async function putSafe(cacheName, request, response) {
  if (!response || response.status !== 200) return response;
  const cache = await caches.open(cacheName);
  await cache.put(request, response.clone());
  return response;
}

async function networkFirst(request, fallbackCacheName = RUNTIME) {
  try {
    const response = await fetch(request);
    await putSafe(fallbackCacheName, request, response);
    return response;
  } catch {
    const cached = await caches.match(request);
    if (cached) return cached;
    const offline = await caches.match(OFFLINE_URL);
    if (offline) return offline;
    throw new Error('Offline and no cached fallback available.');
  }
}

async function staleWhileRevalidate(request, cacheName = RUNTIME) {
  const cached = await caches.match(request);
  const refresh = fetch(request)
    .then((response) => putSafe(cacheName, request, response))
    .catch(() => null);
  return cached || refresh || fetch(request);
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(APP_SHELL)
      .then((cache) => cache.addAll(APP_SHELL_URLS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys
      .filter((key) => !key.startsWith(VERSION))
      .map((key) => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (!sameOrigin(url)) return;
  if (isSensitive(url)) return;

  if (request.mode === 'navigate') {
    event.respondWith(networkFirst(request, RUNTIME));
    return;
  }

  if (isReadApi(url, request)) {
    event.respondWith(networkFirst(request, API_CACHE));
    return;
  }

  if (isStaticAsset(url, request)) {
    event.respondWith(staleWhileRevalidate(request, RUNTIME));
  }
});

self.addEventListener('sync', (event) => {
  if (event.tag !== 'mav-offline-sync') return;
  event.waitUntil((async () => {
    const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const client of clients) client.postMessage({ type: 'MAV_SYNC_NOW' });
  })());
});
