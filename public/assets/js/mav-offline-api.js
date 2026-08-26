'use strict';

(function () {
  const ORDER_ENDPOINT = '/admin/orders';
  const PRODUCT_ENDPOINT = '/admin/sales/products';

  function isOrderRequest(url, options) {
    const path = new URL(url, location.origin).pathname;
    return path === ORDER_ENDPOINT && String(options?.method || 'GET').toUpperCase() === 'POST';
  }

  function jsonResponse(payload, status = 200) {
    return new Response(JSON.stringify(payload), {
      status,
      headers: { 'Content-Type': 'application/json' }
    });
  }

  async function parseBody(body) {
    if (!body) return Object.create(null);
    if (typeof body === 'string') {
      try { return JSON.parse(body); } catch { return { raw: body }; }
    }
    if (typeof body === 'object') return body;
    return Object.create(null);
  }

  async function queueOrder(url, options, reason) {
    const body = await parseBody(options.body);
    const key = body.offline_idempotency_key || window.MAVOfflineDB.idempotencyKey();
    const payload = {
      ...body,
      offline_idempotency_key: key,
      source: body.source || 'offline-pwa',
      client_created_at: body.client_created_at || new Date().toISOString(),
      sync_status: 'queued'
    };

    const item = await window.MAVOfflineDB.enqueue({
      type: 'http',
      method: 'POST',
      url: new URL(url, location.origin).pathname,
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
        'X-RawNode-Offline': '1',
        'X-Idempotency-Key': key
      },
      body: payload,
      idempotencyKey: key,
      reason: reason || 'offline',
      status: 'pending'
    });

    try {
      if ('serviceWorker' in navigator && 'SyncManager' in window) {
        const reg = await navigator.serviceWorker.ready;
        await reg.sync.register('mav-offline-sync');
      }
    } catch {
      // Background Sync is optional; foreground sync still works.
    }

    window.dispatchEvent(new CustomEvent('mav:queue-updated', { detail: item }));

    return jsonResponse({
      ok: true,
      queued: true,
      offline: true,
      message: 'Order saved offline. It will sync automatically when the connection returns.',
      queueId: item.id,
      offline_idempotency_key: key
    }, 202);
  }

  async function request(url, options = {}) {
    const normalized = {
      credentials: 'same-origin',
      ...options,
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
        ...(options.headers || {})
      }
    };

    if (normalized.body && typeof normalized.body !== 'string') {
      normalized.body = JSON.stringify(normalized.body);
    }

    if (isOrderRequest(url, normalized) && !navigator.onLine) {
      return queueOrder(url, normalized, 'navigator-offline');
    }

    try {
      return await fetch(url, normalized);
    } catch (err) {
      if (isOrderRequest(url, normalized)) return queueOrder(url, normalized, err.message || 'network-error');
      throw err;
    }
  }

  async function getJSON(url, options = {}) {
    try {
      const response = await fetch(url, {
        credentials: 'same-origin',
        headers: { Accept: 'application/json', 'X-Requested-With': 'XMLHttpRequest' }
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = await response.json();
      if (options.productCatalog) {
        const products = Array.isArray(data.data) ? data.data : Array.isArray(data.products) ? data.products : [];
        await window.MAVOfflineDB.setProducts(products);
        await window.MAVOfflineDB.setKey('products:lastSync', new Date().toISOString());
      }
      return data;
    } catch (err) {
      if (options.productCatalog) {
        const products = await window.MAVOfflineDB.getProducts();
        return { ok: true, offline: true, source: 'indexeddb', data: products, products };
      }
      throw err;
    }
  }

  async function flush() {
    if (!navigator.onLine) return { ok: false, offline: true };
    const items = await window.MAVOfflineDB.pendingQueue();
    const result = { ok: true, attempted: 0, synced: 0, failed: 0, conflicts: 0 };

    for (const item of items) {
      result.attempted++;
      try {
        await window.MAVOfflineDB.markQueue(item.id, { status: 'syncing', attempts: (item.attempts || 0) + 1 });
        const response = await fetch(item.url, {
          method: item.method,
          credentials: 'same-origin',
          headers: item.headers || {},
          body: JSON.stringify({ ...(item.body || {}), sync_status: 'synced' })
        });

        const payload = await response.json().catch(() => ({}));

        if (response.ok) {
          await window.MAVOfflineDB.deleteQueue(item.id);
          result.synced++;
          window.dispatchEvent(new CustomEvent('mav:order-synced', { detail: payload }));
          continue;
        }

        if (response.status === 409 || response.status === 422) {
          result.conflicts++;
          await window.MAVOfflineDB.markQueue(item.id, { status: 'conflict', lastError: payload.message || `HTTP ${response.status}`, server: payload });
          continue;
        }

        result.failed++;
        await window.MAVOfflineDB.markQueue(item.id, { status: 'retry', lastError: payload.message || `HTTP ${response.status}` });
      } catch (err) {
        result.failed++;
        await window.MAVOfflineDB.markQueue(item.id, { status: 'retry', lastError: err.message || String(err) });
      }
    }

    window.dispatchEvent(new CustomEvent('mav:queue-flushed', { detail: result }));
    return result;
  }

  window.MAVOfflineAPI = {
    request,
    getJSON,
    flush,
    queueOrder,
    PRODUCT_ENDPOINT,
    ORDER_ENDPOINT
  };

  window.addEventListener('online', () => flush());
  navigator.serviceWorker?.addEventListener?.('message', (event) => {
    if (event.data?.type === 'MAV_SYNC_NOW') flush();
  });
})();
