'use strict';

import StorageVariableContract from './StorageVariableContract.js';
import StoragePolicyDefinition from './StoragePolicyDefinition.js';
import StoragePipelineDefinition from './StoragePipelineDefinition.js';
import StorageVariantDefinition from './StorageVariantDefinition.js';
import { array, clone, deepFreeze, isPlainObject, kebab } from '../support/index.js';
import { StorageStudioConfigurationError } from '../errors/StorageStudioError.js';

export class StoredAssetDefinition {
  constructor(data = {}, options = {}) {
    if (!isPlainObject(data)) throw new StorageStudioConfigurationError('Stored asset data must be an object.');
    this.data = deepFreeze(clone(data, { circular: 'throw', includeBuffers: false }));
    this.context = deepFreeze(clone(options.context || {}, { circular: 'throw' }));
  }

  static definitionName = null;
  static type = 'file';
  static version = 1;

  definition() { return this.constructor.storageName || this.constructor.definitionName || this.constructor.name || null; }
  assetType() { return this.constructor.type || 'file'; }
  version() { return Number(this.constructor.version || 1); }
  disk() { return this.data.disk || 'local'; }
  path() { return this.data.path || this.data.filename || null; }
  visibility() { return this.data.visibility || 'private'; }
  variables() { return {}; }
  policy() { return {}; }
  pipeline() { return {}; }
  variants() { return []; }
  metadata() { return this.data.metadata || {}; }
  tags() { return this.data.tags || []; }
  tenant() { return this.data.tenantId || this.data.tenant || null; }
  retention() { return null; }
  encryption() { return null; }
  integrity() { return { algorithm: 'sha256', required: true }; }
  view() { return null; }

  describe() {
    const canonical = this.constructor.storageName || this.constructor.definitionName || this.constructor.name;
    return deepFreeze({
      name: canonical,
      id: kebab(String(canonical || '')),
      type: String(this.assetType() || 'file').toLowerCase(),
      version: this.version(),
      disk: this.disk(),
      path: this.path(),
      visibility: this.visibility(),
      variables: StorageVariableContract.create(this.variables()).toJSON(),
      policy: StoragePolicyDefinition.create({ visibility: this.visibility(), ...this.policy() }).toJSON(),
      pipeline: StoragePipelineDefinition.create({ name: `${canonical || 'asset'}-pipeline`, ...this.pipeline() }).toJSON(),
      variants: Object.freeze(array(this.variants()).map((item) => StorageVariantDefinition.create(item).toJSON())),
      metadata: deepFreeze(clone(this.metadata(), { circular: 'throw' }) || {}),
      tags: Object.freeze(array(this.tags()).map(String)),
      tenant: this.tenant(),
      retention: this.retention(),
      encryption: deepFreeze(clone(this.encryption(), { circular: 'throw' })),
      integrity: deepFreeze(clone(this.integrity(), { circular: 'throw' })),
      view: this.view(),
    });
  }
}

export default StoredAssetDefinition;
