'use strict';

import StorageLintReport from './StorageLintReport.js';
import { array, isStorageUri, normalizeObjectPath, parseBytes } from '../support/index.js';
import { StorageStudioValidationError } from '../errors/StorageStudioError.js';

const TYPES = new Set(['file', 'image', 'video', 'audio', 'document', 'archive', 'data']);
const VISIBILITY = new Set(['public', 'private', 'protected', 'quarantine', 'temporary']);

export class StorageAssetValidator {
  validate(input, options = {}) {
    const definition = typeof input?.describe === 'function' ? input.describe() : input;
    const report = new StorageLintReport({ subject: definition?.name || 'storage asset' });
    if (!definition || typeof definition !== 'object') report.error('STORAGE_ASSET_INVALID', 'Storage asset definition must resolve to an object.');
    else {
      if (!definition.name) report.error('STORAGE_ASSET_NAME_REQUIRED', 'Storage asset definition name is required.');
      if (!TYPES.has(String(definition.type || '').toLowerCase())) report.error('STORAGE_ASSET_TYPE_INVALID', `Unsupported asset type [${definition.type}].`);
      if (!definition.disk) report.error('STORAGE_ASSET_DISK_REQUIRED', 'Storage asset disk is required.');
      if (!definition.path) report.warn('STORAGE_ASSET_PATH_DYNAMIC', 'Storage asset path is not resolved until runtime.');
      else if (!isStorageUri(definition.path)) {
        try { normalizeObjectPath(definition.path); } catch (error) { report.error('STORAGE_ASSET_PATH_INVALID', error.message); }
      }
      if (!VISIBILITY.has(String(definition.visibility || '').toLowerCase())) report.error('STORAGE_ASSET_VISIBILITY_INVALID', `Unsupported visibility [${definition.visibility}].`);
      const policy = definition.policy || {};
      const maxBytes = parseBytes(policy.maxBytes, 0);
      const minBytes = parseBytes(policy.minBytes, 0);
      if (maxBytes && minBytes > maxBytes) report.error('STORAGE_ASSET_SIZE_POLICY_INVALID', 'minBytes may not exceed maxBytes.');
      const names = new Set();
      for (const variant of array(definition.variants)) {
        if (!variant?.name) report.error('STORAGE_VARIANT_NAME_REQUIRED', 'Every storage variant requires a name.');
        else if (names.has(variant.name)) report.error('STORAGE_VARIANT_DUPLICATE', `Duplicate variant [${variant.name}].`);
        else names.add(variant.name);
      }
      if (policy.maxVariants != null && names.size > policy.maxVariants) report.error('STORAGE_VARIANT_LIMIT', `Asset declares ${names.size} variants but policy allows ${policy.maxVariants}.`);
      if (definition.type === 'image' && !policy.allowedContentTypes?.length) report.warn('STORAGE_IMAGE_MIME_UNBOUNDED', 'Image definition does not declare allowed content types.');
      if (definition.visibility === 'public' && policy.requireEncryption) report.warn('STORAGE_PUBLIC_ENCRYPTED', 'Public asset requires encryption; public delivery will need an explicit decryption gateway.');
      report.metric('variants', names.size);
      report.metric('maxBytes', maxBytes);
    }
    if (!report.ok && options.throw !== false) throw new StorageStudioValidationError('Storage asset definition failed validation.', { details: report.toJSON() });
    return report;
  }
}

export default StorageAssetValidator;
