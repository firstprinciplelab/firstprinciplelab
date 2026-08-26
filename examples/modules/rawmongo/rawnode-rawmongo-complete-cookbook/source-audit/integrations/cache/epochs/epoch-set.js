'use strict';

import { CacheTagSet } from '../tags/tag-set.js';

/**
 * Store and namespace epochs reuse the proven generational-counter primitive.
 * Old Redis keys become unreachable without SCAN or delete storms.
 */
export class CacheEpochSet {
  constructor(cache, options = {}) {
    this.tags = new CacheTagSet(cache, {
      prefix: options.prefix || '__rncache:epoch',
      maxLocalTags: options.maxLocalEpochs || 100_000,
      localTtlMs: options.localTtlMs || 60_000,
      maxKeyBytes: options.maxKeyBytes,
      clock: options.clock,
    });
  }

  storeName(store) { return `store:${String(store || 'default')}`; }
  namespaceName(namespace) { return `namespace:${String(namespace || 'default')}`; }

  async storeVersion(store) { return this.tags.version(this.storeName(store)); }
  async namespaceVersion(namespace) { return this.tags.version(this.namespaceName(namespace)); }

  async versions(store, namespace = null) {
    const names = [this.storeName(store)];
    if (namespace) names.push(this.namespaceName(namespace));
    const values = await this.tags.versions(names);
    return { store: values[0] || 1, namespace: namespace ? (values[1] || 1) : null };
  }

  async bumpStore(store) {
    const name = this.storeName(store);
    const result = await this.tags.flush([name]);
    return result[name] || 2;
  }

  async bumpNamespace(namespace) {
    const name = this.namespaceName(namespace);
    const result = await this.tags.flush([name]);
    return result[name] || 2;
  }

  apply({ store, storeVersion, namespace, namespaceVersion } = {}) {
    const versions = {};
    if (store && storeVersion) versions[this.storeName(store)] = storeVersion;
    if (namespace && namespaceVersion) versions[this.namespaceName(namespace)] = namespaceVersion;
    return this.tags.applyVersions(versions);
  }

  clearLocal() { return this.tags.clearLocal(); }
  snapshot() { return this.tags.snapshot(); }
}

export default CacheEpochSet;
