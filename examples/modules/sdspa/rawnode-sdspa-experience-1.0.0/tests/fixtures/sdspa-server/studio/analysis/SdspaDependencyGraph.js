'use strict';
import { deepFreeze } from '../support/index.js';
export class SdspaDependencyGraph {
  build(items = [], options = {}) {
    const byId = new Map(items.map((item) => [String(item.id), item]));
    const edges = []; const missing = []; const cycles = []; const order = [];
    const permanent = new Set(); const temporary = new Set();
    const visit = (item, trail = []) => {
      if (permanent.has(item.id)) return;
      if (temporary.has(item.id)) { cycles.push([...trail, item.id]); return; }
      temporary.add(item.id);
      for (const dependency of item.dependencies || []) {
        edges.push({ from: item.id, to: dependency });
        const child = byId.get(String(dependency));
        if (!child) missing.push({ from: item.id, dependency });
        else visit(child, [...trail, item.id]);
      }
      temporary.delete(item.id); permanent.add(item.id); order.push(item.id);
    };
    for (const item of items) visit(item);
    return deepFreeze({ ok: !missing.length && !cycles.length, edges, missing, cycles, order, kind: options.kind || 'dependency' });
  }
}
export default SdspaDependencyGraph;
