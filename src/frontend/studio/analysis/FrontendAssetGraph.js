'use strict';

import path from 'node:path';
import { normalizePath } from '../support/index.js';

export class FrontendAssetGraph {
  constructor(options = {}) { this.root = path.resolve(options.root || process.cwd()); }

  build(files = [], importMap = {}) {
    const byPath = new Map(files.map((file) => [normalizePath(file.path), file]));
    const edges = [];
    const external = [];
    const unresolved = [];
    for (const file of files) {
      if (!file.imports?.length) continue;
      for (const specifier of file.imports) {
        const resolved = resolveSpecifier(file.path, specifier, importMap);
        if (resolved && byPath.has(resolved)) edges.push(Object.freeze({ from: file.path, to: resolved, specifier }));
        else if (specifier.startsWith('#') && hasImportMapEntry(specifier, importMap)) external.push(Object.freeze({ from: file.path, specifier, target: resolved }));
        else if (specifier.startsWith('.') || specifier.startsWith('#')) unresolved.push(Object.freeze({ from: file.path, specifier, resolved }));
      }
    }
    const cycles = detectCycles(byPath.keys(), edges);
    return Object.freeze({ nodes: Object.freeze([...byPath.keys()].sort()), edges: Object.freeze(edges), external: Object.freeze(external), unresolved: Object.freeze(unresolved), cycles: Object.freeze(cycles), ok: unresolved.length === 0 && cycles.length === 0 });
  }
}
function resolveSpecifier(from, specifier, importMap) {
  if (specifier.startsWith('.')) return normalizePath(path.posix.normalize(path.posix.join(path.posix.dirname(normalizePath(from)), specifier.endsWith('.js') ? specifier : `${specifier}.js`)));
  if (specifier.startsWith('#')) {
    const exact = importMap[specifier];
    if (exact) return publicTarget(exact);
    const prefix = Object.keys(importMap).filter((key) => key.endsWith('/') && specifier.startsWith(key)).sort((a, b) => b.length - a.length)[0];
    if (prefix) return publicTarget(`${importMap[prefix]}${specifier.slice(prefix.length)}`);
  }
  return null;
}
function hasImportMapEntry(specifier, importMap) { if (Object.prototype.hasOwnProperty.call(importMap, specifier)) return true; return Object.keys(importMap).some((key) => key.endsWith('/') && specifier.startsWith(key)); }
function publicTarget(target) { const value = String(target); if (!value.startsWith('/assets/')) return null; return normalizePath(`resources/${value.replace(/^\/+/, '')}`); }
function detectCycles(nodes, edges) {
  const adjacency = new Map([...nodes].map((node) => [node, []]));
  for (const edge of edges) adjacency.get(edge.from)?.push(edge.to);
  const visiting = new Set(); const visited = new Set(); const stack = []; const cycles = [];
  const visit = (node) => {
    if (visiting.has(node)) { const index = stack.indexOf(node); cycles.push(Object.freeze([...stack.slice(index), node])); return; }
    if (visited.has(node)) return;
    visiting.add(node); stack.push(node);
    for (const next of adjacency.get(node) || []) visit(next);
    stack.pop(); visiting.delete(node); visited.add(node);
  };
  for (const node of adjacency.keys()) visit(node);
  return cycles;
}
export default FrontendAssetGraph;
