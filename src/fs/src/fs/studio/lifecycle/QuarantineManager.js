'use strict';

import { normalizeObjectPath, randomId, safeError } from '../support/index.js';
import { StorageStudioConfigurationError } from '../errors/StorageStudioError.js';

export class QuarantineManager {
  constructor(options = {}) {
    this.engineResolver = options.engineResolver || (() => options.engine || null);
    this.prefix = options.prefix || 'quarantine';
    this.mount = options.mount || 'quarantine';
    this.events = options.events || null;
    this.repository = options.repository || null;
  }

  async quarantine(sourceUri, options = {}) {
    const engine = this.engineResolver();
    if (!engine) throw new StorageStudioConfigurationError('RNFS engine is required for quarantine.');
    const filename = String(sourceUri).split('/').pop() || 'asset.bin';
    const path = normalizeObjectPath(`${this.prefix}/${new Date().toISOString().slice(0, 10)}/${randomId('q')}/${filename}`);
    const destination = options.destinationUri || `${this.mount}://${this.mount}/${path}`;
    const moved = await engine.move(sourceUri, destination, { overwrite: false, ...(options.move || {}) }, options.context || {});
    const record = { id: randomId('quarantine'), uri: destination, sourceUri, status: 'quarantined', reason: options.reason || 'policy', definition: options.definition || null, tenantId: options.tenantId || null, createdAt: new Date().toISOString(), details: options.details || null };
    try { await engine.setMetadata?.(destination, { quarantine: record, visibility: 'quarantine' }, { merge: true }, options.context || {}); } catch {}
    try { await this.repository?.put?.(record); } catch (error) { record.repositoryError = safeError(error); }
    await this.events?.dispatch?.('storage:asset:quarantined', record).catch?.(() => {});
    return { ok: true, ...record, moved };
  }

  async release(uri, destinationUri, options = {}) {
    const engine = this.engineResolver();
    const moved = await engine.move(uri, destinationUri, { overwrite: options.overwrite === true }, options.context || {});
    await this.events?.dispatch?.('storage:asset:released', { uri, destinationUri, tenantId: options.tenantId || null }).catch?.(() => {});
    return { ok: true, uri: destinationUri, moved };
  }
}

export default QuarantineManager;
