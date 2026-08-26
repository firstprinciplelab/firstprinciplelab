'use strict';
import { deepFreeze } from '../support/index.js';
export class UdpRouteGraphCompiler {
  constructor(options = {}) { this.registry = options.registry; }
  compile() {
    const definitions = this.registry.all();
    const nodes = definitions.map((entry) => ({ id: `${entry.kind}:${entry.id}`, kind: entry.kind, label: entry.id }));
    const edges = [];
    for (const entry of definitions) {
      for (const dependency of entry.dependencies || []) {
        edges.push({ from: `${entry.kind}:${entry.id}`, to: String(dependency), type: 'dependency' });
      }
      if (entry.kind === 'application') {
        for (const owned of entry.definitions || []) {
          edges.push({ from: `application:${entry.id}`, to: String(owned), type: 'owns' });
        }
      }
      if (['datagram','command','query','event','broadcast'].includes(entry.kind)) {
        edges.push({ from: `${entry.kind}:${entry.id}`, to: `route:${entry.path}`, type: 'compiles-to' });
      }
    }
    return deepFreeze({ nodes, edges });
  }
}
export default UdpRouteGraphCompiler;
