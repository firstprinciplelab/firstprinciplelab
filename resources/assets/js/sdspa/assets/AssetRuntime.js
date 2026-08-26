import { SdspaAssetError } from '../support/errors.js';
import { retry, withTimeout } from '../support/async.js';
import { sameOriginUrl } from '../support/dom.js';
import { RawNodeAssetBridge } from './RawNodeAssetBridge.js';

export class AssetRuntime {
  constructor(options = {}) {
    this.document = options.document || document;
    this.bridge = options.bridge || new RawNodeAssetBridge(null);
    this.records = new Map();
    this.moduleCache = new Map();
    this.current = new Set();
    this.sequence = 0;
    this.metrics = { created: 0, reused: 0, removed: 0, failures: 0, imports: 0 };
    this._seed();
  }

  static async create(options = {}) {
    const bridge = options.bridge || await RawNodeAssetBridge.discover();
    return new AssetRuntime({ ...options, bridge });
  }

  begin(page) {
    const desired = new Map((page.assets || []).map((asset) => [keyOf(asset), asset]));
    return {
      id: `asset-tx-${++this.sequence}`,
      page,
      desired,
      previous: new Set(this.current),
      staged: new Set(),
      acquired: new Set(),
      released: new Set(),
      modules: new Map(),
      committed: false,
      finalized: false,
      rolledBack: false,
    };
  }

  async prepare(transaction, options = {}) {
    const ordered = topological([...transaction.desired.values()]);
    for (const asset of ordered) {
      if (asset.phase !== 'before-commit' && asset.critical !== true) continue;
      try {
        const record = await this.ensure(asset, { transaction, signal: options.signal });
        transaction.staged.add(record.key);
        if (asset.type === 'module' && record.module) transaction.modules.set(asset.id, record.module);
      } catch (error) {
        this.metrics.failures++;
        if (asset.required !== false) throw new SdspaAssetError(`Required SDSPA asset '${asset.id}' failed to prepare.`, {
          cause: error,
          code: 'SDSPA_REQUIRED_ASSET_FAILED',
          navigationId: transaction.page.navigationId,
          details: { asset: asset.id, url: asset.url },
        });
      }
    }
    return transaction;
  }

  async ensure(asset, context = {}) {
    const key = keyOf(asset);
    const current = this.records.get(key);
    if (current) {
      this.metrics.reused++;
      await current.ready;
      return current;
    }
    const record = {
      key,
      asset,
      node: null,
      module: null,
      refs: 0,
      createdByRuntime: true,
      adoptedFromDocument: false,
      removableWhenReleased: false,
      originalAssetDecoration: null,
      status: 'preparing',
      ready: null,
      error: null,
      originalMedia: null,
    };
    this.records.set(key, record);
    this.metrics.created++;
    record.ready = this._load(record, context).then(() => { record.status = 'ready'; return record; }).catch((error) => {
      record.status = 'failed';
      record.error = error;
      this.records.delete(key);
      if (record.createdByRuntime) record.node?.remove?.();
      else if (record.adoptedFromDocument) {
        restoreAssetDecoration(
          record.node,
          record.originalAssetDecoration,
        );
      }
      throw error;
    });
    return await record.ready;
  }

  async _load(record, context) {
    const asset = record.asset;
    const bridgeResult = await this.bridge.preload(asset, context);
    if (bridgeResult?.module) record.module = bridgeResult.module;
    if (asset.type === 'module') {
      record.module = record.module || await this.importModule(asset.url || asset.specifier, { timeoutMs: asset.timeoutMs, signal: context.signal });
      return;
    }
    if (asset.type === 'style') return await this._style(record, context);
    if (asset.type === 'script') return await this._script(record, context);
    if (asset.type === 'image' || asset.type === 'font' || asset.type === 'fetch' || asset.type === 'json' || asset.type === 'media') return await this._fetch(record, context);
    if (['preload', 'module-preload', 'preconnect'].includes(asset.type)) return await this._link(record, context);
  }

  async _style(record, context) {
    const { asset } = record;
    if (asset.content != null) {
      const node = this.document.createElement('style');
      decorate(node, asset);
      node.media = 'not all';
      node.textContent = String(asset.content).replace(/<\/style/gi, '<\\/style');
      this.document.head.append(node);
      record.node = node;
      record.originalMedia = asset.media || '';
      return;
    }
    const existing = findExisting(this.document, asset);
    if (existing) {
      record.node = existing;
      record.createdByRuntime = false;
      record.adoptedFromDocument = true;
      record.removableWhenReleased = isCollectible(asset);
      record.originalAssetDecoration = captureAssetDecoration(existing);
      record.originalMedia = existing.media || asset.media || '';
      decorate(existing, asset);
      if (!existing.sheet) await waitNode(existing, asset.timeoutMs, context.signal);
      return;
    }
    const node = this.document.createElement('link');
    node.rel = 'stylesheet';
    node.href = normalizeAssetUrl(asset.url);
    node.media = 'not all';
    record.originalMedia = asset.media || '';
    decorate(node, asset);
    record.node = node;
    const ready = waitNode(node, asset.timeoutMs, context.signal);
    this.document.head.append(node);
    await ready;
  }

  async _script(record, context) {
    const { asset } = record;
    if (asset.content != null) {
      if (asset.required !== false) throw new SdspaAssetError(`Inline executable asset '${asset.id}' is not allowed.`, { code: 'SDSPA_INLINE_SCRIPT_REJECTED' });
      return;
    }
    const existing = findExisting(this.document, asset);
    if (existing) {
      record.node = existing;
      record.createdByRuntime = false;
      record.adoptedFromDocument = true;
      record.removableWhenReleased = isCollectible(asset);
      record.originalAssetDecoration = captureAssetDecoration(existing);
      decorate(existing, asset);
      return;
    }
    const node = this.document.createElement('script');
    node.src = normalizeAssetUrl(asset.url);
    node.async = false;
    decorate(node, asset);
    record.node = node;
    const ready = waitNode(node, asset.timeoutMs, context.signal);
    this.document.head.append(node);
    await ready;
  }

  async _link(record, context) {
    const { asset } = record;
    const node = this.document.createElement('link');
    node.rel = asset.type === 'module-preload' ? 'modulepreload' : asset.type;
    node.href = normalizeAssetUrl(asset.url);
    if (asset.as) node.as = asset.as;
    decorate(node, asset);
    record.node = node;
    this.document.head.append(node);
    if (asset.type !== 'preconnect') await waitNode(node, asset.timeoutMs, context.signal, true);
  }

  async _fetch(record, context) {
    const { asset } = record;
    if (!asset.url) return;
    await retry(async () => {
      const response = await withTimeout(fetch(normalizeAssetUrl(asset.url), {
        method: 'GET', credentials: 'same-origin', cache: 'force-cache', signal: context.signal,
      }), asset.timeoutMs, { code: 'SDSPA_ASSET_FETCH_TIMEOUT' });
      if (!response.ok) throw new Error(`Asset fetch failed with HTTP ${response.status}.`);
      if (asset.type === 'json') await response.json();
    }, { retries: asset.retries || 0, signal: context.signal });
  }

  async importModule(specifier, options = {}) {
    const key = normalizeModuleSpecifier(specifier);
    if (this.moduleCache.has(key)) return await this.moduleCache.get(key);
    const operation = (async () => {
      const bridged = await this.bridge.importModule(key, options);
      if (bridged) return bridged;
      this.metrics.imports++;
      return await import(key);
    })();
    this.moduleCache.set(key, operation);
    try { return await withTimeout(operation, options.timeoutMs || 15_000, { code: 'SDSPA_MODULE_IMPORT_TIMEOUT' }); }
    catch (error) { this.moduleCache.delete(key); throw error; }
  }

  commit(transaction) {
    if (transaction.committed) return transaction;
    for (const [key, asset] of transaction.desired) {
      const record = this.records.get(key);
      if (!record) continue;
      record.refs++;
      transaction.acquired.add(key);
      if (record.node && asset.type === 'style') record.node.media = record.originalMedia || 'all';
    }
    for (const key of transaction.previous) {
      if (transaction.desired.has(key)) continue;
      const record = this.records.get(key);
      if (!record) continue;
      record.refs = Math.max(0, record.refs - 1);
      transaction.released.add(key);
    }
    this.current = new Set(transaction.desired.keys());
    transaction.committed = true;
    return transaction;
  }

  async prepareDeferred(transaction, options = {}) {
    for (const asset of transaction.desired.values()) {
      if (asset.phase === 'before-commit' || asset.critical === true) continue;
      try { await this.ensure(asset, { transaction, signal: options.signal }); }
      catch (error) {
        if (asset.required !== false) throw error;
      }
    }
  }

  finalize(transaction) {
    if (!transaction.committed || transaction.finalized) return transaction;
    for (const key of transaction.released) this._collect(key);
    transaction.finalized = true;
    return transaction;
  }

  rollback(transaction) {
    if (transaction.rolledBack) return;
    if (transaction.committed) {
      for (const key of transaction.acquired) {
        const record = this.records.get(key);
        if (record) record.refs = Math.max(0, record.refs - 1);
      }
      for (const key of transaction.released) {
        const record = this.records.get(key);
        if (record) record.refs++;
      }
      this.current = new Set(transaction.previous);
    }
    for (const key of transaction.staged) {
      if (transaction.previous.has(key)) continue;
      const record = this.records.get(key);
      if (record?.refs !== 0) continue;
      if (record.createdByRuntime) record.node?.remove?.();
      else if (record.adoptedFromDocument) {
        restoreAssetDecoration(
          record.node,
          record.originalAssetDecoration,
        );
      }
      if (record.createdByRuntime || record.adoptedFromDocument) {
        this.records.delete(key);
      }
    }
    transaction.rolledBack = true;
  }

  _collect(key) {
    const record = this.records.get(key);
    if (!record || record.refs > 0 || record.asset.unload === 'never' || record.asset.scope === 'application') return;
    if (record.createdByRuntime || record.removableWhenReleased) {
      record.node?.remove?.();
    }
    this.records.delete(key);
    this.metrics.removed++;
  }

  _seed() {
    for (const node of this.document.querySelectorAll('[data-rn-asset]')) {
      const asset = {
        id: node.dataset.rnAsset,
        fingerprint: node.dataset.rnAssetFingerprint || node.dataset.rnAsset,
        scope: node.dataset.rnAssetScope || 'application',
        type: node.tagName === 'LINK' && node.rel === 'stylesheet' ? 'style' : node.tagName === 'STYLE' ? 'style' : node.tagName === 'SCRIPT' ? 'module' : 'preload',
        url: node.href || node.src || null,
        unload: 'never',
      };
      const key = keyOf(asset);
      this.records.set(key, {
        key,
        asset,
        node,
        module: null,
        refs: 1,
        createdByRuntime: false,
        adoptedFromDocument: true,
        removableWhenReleased: isCollectible(asset),
        status: 'ready',
        ready: Promise.resolve(),
        error: null,
        originalMedia: node.media || '',
      });
      this.current.add(key);
    }
  }

  snapshot() {
    return {
      current: [...this.current],
      records: [...this.records.values()].map((record) => ({
        key: record.key,
        id: record.asset.id,
        type: record.asset.type,
        refs: record.refs,
        status: record.status,
        createdByRuntime: record.createdByRuntime,
        adoptedFromDocument: record.adoptedFromDocument === true,
        removableWhenReleased: record.removableWhenReleased === true,
      })),
      modules: [...this.moduleCache.keys()],
      bridge: this.bridge.snapshot(),
      metrics: { ...this.metrics },
    };
  }
}

function keyOf(asset) { return `${asset.id || asset.url}:${asset.fingerprint || asset.url || asset.content || ''}`; }
function isCollectible(asset = {}) {
  const scope = String(asset.scope || 'page');
  return asset.unload !== 'never'
    && scope !== 'application'
    && scope !== 'core';
}
function normalizeAssetUrl(value) {
  if (!value) return value;
  const same = sameOriginUrl(value);
  return same ? same.href : String(value);
}
function normalizeModuleSpecifier(value) {
  const specifier = String(value || '');
  if (/^[A-Za-z][A-Za-z0-9+.-]*:/.test(specifier)) {
    const same = sameOriginUrl(specifier);
    if (!same) throw new SdspaAssetError(`Cross-origin module '${specifier}' was rejected.`, { code: 'SDSPA_MODULE_CROSS_ORIGIN' });
    return same.href;
  }
  return specifier;
}
function captureAssetDecoration(node) {
  return {
    rnAsset: Object.prototype.hasOwnProperty.call(
      node.dataset,
      'rnAsset',
    ) ? node.dataset.rnAsset : undefined,
    rnAssetFingerprint: Object.prototype.hasOwnProperty.call(
      node.dataset,
      'rnAssetFingerprint',
    ) ? node.dataset.rnAssetFingerprint : undefined,
    rnAssetScope: Object.prototype.hasOwnProperty.call(
      node.dataset,
      'rnAssetScope',
    ) ? node.dataset.rnAssetScope : undefined,
  };
}
function restoreAssetDecoration(node, snapshot) {
  if (!node?.dataset || !snapshot) return;
  for (const key of [
    'rnAsset',
    'rnAssetFingerprint',
    'rnAssetScope',
  ]) {
    if (snapshot[key] === undefined) delete node.dataset[key];
    else node.dataset[key] = snapshot[key];
  }
}
function decorate(node, asset) {
  node.dataset.rnAsset = asset.id;
  node.dataset.rnAssetFingerprint = asset.fingerprint || asset.id;
  node.dataset.rnAssetScope = asset.scope || 'page';
  if (asset.integrity) node.integrity = asset.integrity;
  if (asset.crossorigin) node.crossOrigin = asset.crossorigin;
  if (asset.referrerpolicy) node.referrerPolicy = asset.referrerpolicy;
  if (asset.nonce) node.nonce = asset.nonce;
  if (asset.fetchpriority) node.fetchPriority = asset.fetchpriority;
  for (const [key, value] of Object.entries(asset.attributes || {})) if (!/^on/i.test(key)) node.setAttribute(key, value);
}
function findExisting(documentNode, asset) {
  const escapedId = globalThis.CSS?.escape ? CSS.escape(asset.id) : String(asset.id).replace(/"/g, '\\"');
  return documentNode.querySelector(`[data-rn-asset="${escapedId}"]`)
    || (asset.url ? [...documentNode.querySelectorAll('link[href],script[src]')].find((node) => new URL(node.href || node.src, location.href).href === new URL(asset.url, location.href).href) : null);
}
function waitNode(node, timeoutMs, signal, optional = false) {
  if (node.tagName === 'LINK' && node.rel === 'stylesheet' && node.sheet) return Promise.resolve();
  return withTimeout(new Promise((resolve, reject) => {
    const cleanup = () => { node.removeEventListener('load', onLoad); node.removeEventListener('error', onError); signal?.removeEventListener('abort', onAbort); };
    const onLoad = () => { cleanup(); resolve(); };
    const onError = () => { cleanup(); optional ? resolve() : reject(new Error(`Unable to load '${node.href || node.src}'.`)); };
    const onAbort = () => { cleanup(); reject(signal.reason || new DOMException('Aborted', 'AbortError')); };
    node.addEventListener('load', onLoad, { once: true });
    node.addEventListener('error', onError, { once: true });
    signal?.addEventListener('abort', onAbort, { once: true });
  }), timeoutMs || 15_000, { code: 'SDSPA_ASSET_LOAD_TIMEOUT' });
}
function topological(values) {
  const byId = new Map(values.map((asset) => [asset.id, asset]));
  const output = [];
  const permanent = new Set();
  const temporary = new Set();
  const visit = (asset) => {
    if (permanent.has(asset.id)) return;
    if (temporary.has(asset.id)) throw new SdspaAssetError(`Circular asset dependency at '${asset.id}'.`, { code: 'SDSPA_ASSET_DEPENDENCY_CYCLE' });
    temporary.add(asset.id);
    for (const dependency of asset.dependencies || []) {
      const candidate = byId.get(dependency);
      if (!candidate) throw new SdspaAssetError(`Missing asset dependency '${dependency}'.`, { code: 'SDSPA_ASSET_DEPENDENCY_MISSING' });
      visit(candidate);
    }
    temporary.delete(asset.id);
    permanent.add(asset.id);
    output.push(asset);
  };
  for (const asset of values) visit(asset);
  return output;
}

export default AssetRuntime;
