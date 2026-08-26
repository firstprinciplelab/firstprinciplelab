'use strict';

(function () {
  const DB_NAME = 'mama-africa-vip-pwa';
  const DB_VERSION = 1;
  let dbPromise = null;

  function openDB() {
    if (dbPromise) return dbPromise;

    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);

      req.onupgradeneeded = () => {
        const db = req.result;

        if (!db.objectStoreNames.contains('queue')) {
          const queue = db.createObjectStore('queue', { keyPath: 'id' });
          queue.createIndex('status', 'status', { unique: false });
          queue.createIndex('createdAt', 'createdAt', { unique: false });
        }

        if (!db.objectStoreNames.contains('keyval')) {
          db.createObjectStore('keyval', { keyPath: 'key' });
        }

        if (!db.objectStoreNames.contains('products')) {
          const products = db.createObjectStore('products', { keyPath: 'id' });
          products.createIndex('name', 'name', { unique: false });
          products.createIndex('sku', 'sku', { unique: false });
          products.createIndex('category', 'category', { unique: false });
        }
      };

      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });

    return dbPromise;
  }

  async function tx(storeName, mode, fn) {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const t = db.transaction(storeName, mode);
      const store = t.objectStore(storeName);
      let value;

      try {
        value = fn(store);
      } catch (err) {
        reject(err);
        return;
      }

      t.oncomplete = () => resolve(value);
      t.onerror = () => reject(t.error);
      t.onabort = () => reject(t.error || new Error('IndexedDB transaction aborted.'));
    });
  }

  function allFromIndex(store, indexName, value) {
    return new Promise((resolve, reject) => {
      const out = [];
      const req = store.index(indexName).openCursor(IDBKeyRange.only(value));
      req.onsuccess = () => {
        const cursor = req.result;
        if (!cursor) return resolve(out);
        out.push(cursor.value);
        cursor.continue();
      };
      req.onerror = () => reject(req.error);
    });
  }

  function id() {
    if (crypto?.randomUUID) return crypto.randomUUID();
    return `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  }

  window.MAVOfflineDB = {
    async enqueue(record) {
      const now = new Date().toISOString();
      const item = {
        id: record.id || id(),
        status: record.status || 'pending',
        createdAt: record.createdAt || now,
        updatedAt: now,
        attempts: record.attempts || 0,
        ...record,
      };
      await tx('queue', 'readwrite', (store) => store.put(item));
      return item;
    },

    async markQueue(idValue, patch) {
      const db = await openDB();
      return new Promise((resolve, reject) => {
        const t = db.transaction('queue', 'readwrite');
        const store = t.objectStore('queue');
        const get = store.get(idValue);
        get.onsuccess = () => {
          const next = { ...(get.result || { id: idValue }), ...patch, updatedAt: new Date().toISOString() };
          store.put(next);
        };
        t.oncomplete = () => resolve(true);
        t.onerror = () => reject(t.error);
      });
    },

    async pendingQueue() {
      const db = await openDB();
      return new Promise((resolve, reject) => {
        const t = db.transaction('queue', 'readonly');
        const store = t.objectStore('queue');
        Promise.all([
          allFromIndex(store, 'status', 'pending'),
          allFromIndex(store, 'status', 'retry')
        ]).then((lists) => resolve(lists.flat().sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)))))
          .catch(reject);
      });
    },

    async allQueue() {
      const db = await openDB();
      return new Promise((resolve, reject) => {
        const t = db.transaction('queue', 'readonly');
        const req = t.objectStore('queue').getAll();
        req.onsuccess = () => resolve(req.result || []);
        req.onerror = () => reject(req.error);
      });
    },

    async deleteQueue(idValue) {
      await tx('queue', 'readwrite', (store) => store.delete(idValue));
      return true;
    },

    async setProducts(products) {
      const list = Array.isArray(products) ? products : [];
      const db = await openDB();
      return new Promise((resolve, reject) => {
        const t = db.transaction('products', 'readwrite');
        const store = t.objectStore('products');
        store.clear();
        for (const product of list) {
          const idValue = String(product.id || product._id || product.product_id || '');
          if (!idValue) continue;
          store.put({ ...product, id: idValue, cachedAt: new Date().toISOString() });
        }
        t.oncomplete = () => resolve(list.length);
        t.onerror = () => reject(t.error);
      });
    },

    async getProducts() {
      const db = await openDB();
      return new Promise((resolve, reject) => {
        const t = db.transaction('products', 'readonly');
        const req = t.objectStore('products').getAll();
        req.onsuccess = () => resolve(req.result || []);
        req.onerror = () => reject(req.error);
      });
    },

    async setKey(key, value) {
      await tx('keyval', 'readwrite', (store) => store.put({ key, value, updatedAt: new Date().toISOString() }));
      return value;
    },

    async getKey(key, fallback = null) {
      const db = await openDB();
      return new Promise((resolve, reject) => {
        const t = db.transaction('keyval', 'readonly');
        const req = t.objectStore('keyval').get(key);
        req.onsuccess = () => resolve(req.result ? req.result.value : fallback);
        req.onerror = () => reject(req.error);
      });
    },

    idempotencyKey() {
      return `mav_${Date.now()}_${id()}`;
    }
  };
})();
