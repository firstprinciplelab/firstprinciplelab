'use strict';
import { freeze } from '../support/index.js';

export class LiveDependencyGraph {
  build(definitions = []) {
    const nodes = definitions.map((definition) => definition.id).sort();
    const edges = [];
    for (const definition of definitions) {
      for (const child of definition.children || []) {
        const target = typeof child === 'string' ? child : child?.component || child?.name;
        if (target) edges.push({ from: definition.id, to: String(target), kind: 'child' });
      }
      if (definition.layout) edges.push({ from: definition.id, to: definition.layout, kind: 'layout' });
      if (definition.companion?.module) edges.push({ from: definition.id, to: definition.companion.module, kind: 'companion' });
    }
    return freeze({ nodes, edges: edges.sort((a, b) => `${a.from}:${a.to}`.localeCompare(`${b.from}:${b.to}`)) });
  }
}
export default LiveDependencyGraph;
