'use strict';

export class AssetManifestVerifier {
  constructor(options = {}) { this.manifest = options.manifest || null; }
  async verify(options = {}) {
    if (!this.manifest?.verify) return { ok: false, supported: false, reason: 'manifest manager unavailable' };
    return await this.manifest.verify(options);
  }
}
export default AssetManifestVerifier;
