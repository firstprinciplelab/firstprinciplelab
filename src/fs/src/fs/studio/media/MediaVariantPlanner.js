'use strict';

import { array, deepFreeze } from '../support/index.js';

export class MediaVariantPlanner {
  plan(definition, asset = {}, existing = []) {
    const source = typeof definition?.describe === 'function' ? definition.describe() : definition || {};
    const current = new Set(array(existing).map((item) => item?.name || item));
    const create = [];
    const unchanged = [];
    for (const variant of array(source.variants)) {
      if (current.has(variant.name)) unchanged.push(variant);
      else create.push({ ...variant, sourceUri: asset.uri || null, assetId: asset.id || null });
    }
    return deepFreeze({ ok: true, asset: asset.id || asset.uri || null, create, unchanged, requiredMissing: create.filter((item) => item.required).map((item) => item.name), safe: true });
  }
}
export default MediaVariantPlanner;
