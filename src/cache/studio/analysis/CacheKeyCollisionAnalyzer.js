'use strict';
export class CacheKeyCollisionAnalyzer {
  analyze(records = []) {
    const byShape = new Map(); const collisions = [];
    for (const record of records) {
      const d = record.definition || record;
      const shape = [d.store, d.namespace, d.keyTemplate].map((v) => String(v || '')).join('|');
      const previous = byShape.get(shape);
      if (previous && previous !== d.id) collisions.push(Object.freeze({ shape, definitions: Object.freeze([previous, d.id].sort()) }));
      else byShape.set(shape, d.id);
    }
    return Object.freeze({ ok: collisions.length === 0, collisions: Object.freeze(collisions) });
  }
}
export default CacheKeyCollisionAnalyzer;
