'use strict';
import { CssFederationManifest } from './CssFederationManifest.js';
import { deepFreeze, sha256 } from '../intelligence/support.js';
export class CssFederationRegistry {
  constructor(options = {}) { this.maxApplications = Math.max(1, Number(options.maxApplications || 10_000)); this.manifests = new Map(); }
  register(input, options = {}) { const manifest = input instanceof CssFederationManifest ? input : new CssFederationManifest(input); const key = manifest.application; const current = this.manifests.get(key); if (current && current.integrity === manifest.integrity) return current; if (!current && this.manifests.size >= this.maxApplications) throw Object.assign(new RangeError('CSS federation application limit exceeded.'), { code: 'CSS_FEDERATION_APPLICATION_LIMIT' }); if (current && options.replace !== true) throw Object.assign(new Error(`CSS federation manifest '${key}' already exists.`), { code: 'CSS_FEDERATION_MANIFEST_EXISTS' }); this.manifests.set(key, manifest); return manifest; }
  get(application) { return this.manifests.get(String(application)) || null; }
  all() { return Object.freeze([...this.manifests.values()]); }
  remove(application) { return this.manifests.delete(String(application)); }
  snapshot() { return deepFreeze({ count: this.manifests.size, revision: sha256([...this.manifests.values()].map((manifest) => [manifest.application, manifest.integrity]).sort()), manifests: [...this.manifests.values()].map((manifest) => manifest.toJSON()) }); }
}
export default CssFederationRegistry;
