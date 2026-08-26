export class RawNodeAssetBridge {
  constructor(runtime = null) {
    this.runtime = runtime;
    this.available = Boolean(runtime);
  }

  static async discover() {
    try {
      const module = await import('#assets');
      const runtime = module.assets || module.default || module.AssetRuntime?.instance || module;
      return new RawNodeAssetBridge(runtime);
    } catch { return new RawNodeAssetBridge(null); }
  }

  async preload(asset, context = {}) {
    if (!this.runtime) return null;
    const fn = this.runtime.preload || this.runtime.load || this.runtime.ensure;
    if (typeof fn !== 'function') return null;
    try { return await fn.call(this.runtime, asset, context); }
    catch { return null; }
  }

  async importModule(specifier, context = {}) {
    if (!this.runtime) return null;
    const fn = this.runtime.importModule || this.runtime.module || this.runtime.import;
    if (typeof fn !== 'function') return null;
    try { return await fn.call(this.runtime, specifier, context); }
    catch { return null; }
  }

  snapshot() {
    try { return this.runtime?.snapshot?.() || this.runtime?.status?.() || { available: this.available }; }
    catch { return { available: this.available }; }
  }
}
export default RawNodeAssetBridge;
