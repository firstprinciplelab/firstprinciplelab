'use strict';

import { csv, deepFreeze, isPlainObject, parseBytes, parseDuration } from '../support/index.js';
import { StorageStudioConfigurationError } from '../errors/StorageStudioError.js';

export class StoragePolicyDefinition {
  constructor(input = {}) {
    if (!isPlainObject(input)) throw new StorageStudioConfigurationError('Storage policy must be an object.');
    this.visibility = ['public', 'private', 'protected', 'quarantine', 'temporary'].includes(String(input.visibility || 'private'))
      ? String(input.visibility || 'private')
      : 'private';
    this.allowedContentTypes = Object.freeze(csv(input.allowedContentTypes || input.mime || []));
    this.deniedContentTypes = Object.freeze(csv(input.deniedContentTypes || []));
    this.allowedExtensions = Object.freeze(csv(input.allowedExtensions || []).map((value) => String(value).replace(/^\./, '').toLowerCase()));
    this.maxBytes = parseBytes(input.maxBytes, 0);
    this.minBytes = parseBytes(input.minBytes, 0);
    this.requireIntegrity = input.requireIntegrity !== false;
    this.integrityAlgorithm = String(input.integrityAlgorithm || 'sha256').toLowerCase();
    this.requireEncryption = input.requireEncryption === true;
    this.requireTenant = input.requireTenant === true;
    this.rejectMimeMismatch = input.rejectMimeMismatch !== false;
    this.rejectActiveSvg = input.rejectActiveSvg !== false;
    this.allowRemoteImport = input.allowRemoteImport === true;
    this.retentionMs = parseDuration(input.retentionMs ?? input.retention, 0);
    this.quarantineOnFailure = input.quarantineOnFailure !== false;
    this.maxMetadataBytes = parseBytes(input.maxMetadataBytes, 256 * 1024);
    this.maxVariants = Number.isSafeInteger(Number(input.maxVariants)) ? Math.max(0, Number(input.maxVariants)) : 32;
    this.extra = deepFreeze({ ...(input.extra || {}) });
    Object.freeze(this);
  }

  static create(input = {}) { return input instanceof this ? input : new this(input); }
  toJSON() { return { ...this }; }
}

export default StoragePolicyDefinition;
