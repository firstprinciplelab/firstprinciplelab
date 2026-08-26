'use strict';
import { ModelCachePolicy } from './ModelCachePolicy.js';
export class DataCacheManifest { build(models = []) { return Object.freeze(models.map((entry) => { const model = entry.definition || entry; return Object.freeze({ model: model.id, collection: model.collection, policy: ModelCachePolicy.fromModel(model) }); }).filter((entry) => entry.policy.enabled)); } }
export default DataCacheManifest;
