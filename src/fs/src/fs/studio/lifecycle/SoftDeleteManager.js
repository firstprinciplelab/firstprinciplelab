'use strict';

export class SoftDeleteManager {
  constructor(options = {}) { this.engineResolver = options.engineResolver || (() => options.engine || null); this.prefix = options.prefix || '.trash'; }
  async remove(uri, options = {}) {
    const engine = this.engineResolver();
    const parsed = String(uri).match(/^([^:]+):\/\/([^/]+)\/(.*)$/);
    if (!parsed) throw new TypeError('A valid RNFS URI is required.');
    const destination = `${parsed[1]}://${parsed[2]}/${this.prefix}/${Date.now()}-${parsed[3]}`;
    const result = await engine.move(uri, destination, { overwrite: false }, options.context || {});
    await engine.setMetadata?.(destination, { softDeleted: true, originalUri: uri, deletedAt: new Date().toISOString() }, { merge: true }, options.context || {});
    return { ok: true, uri: destination, originalUri: uri, result };
  }
}

export default SoftDeleteManager;
