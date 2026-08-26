'use strict';

export class CacheInvalidationGraph {
  build(definitions = [], observers = null) {
    const records = Array.isArray(definitions) ? definitions : [];
    const observerRecords = Array.isArray(observers)
      ? observers
      : records.filter((entry) => (
        (entry.definition || entry).kind === 'observer'
      ));
    const nodes = new Set();
    const edges = [];

    for (const entry of records) {
      const value = entry.definition || entry;
      if (value.kind !== 'cache') continue;
      nodes.add(`cache:${value.id}`);
      for (const event of value.invalidateOn || []) {
        nodes.add(`event:${event}`);
        edges.push(Object.freeze({
          from: `event:${event}`,
          to: `cache:${value.id}`,
          cache: value.id,
          mode: 'definition',
        }));
      }
    }

    for (const entry of observerRecords) {
      const value = entry.definition || entry;
      if (value.kind !== 'observer') continue;
      const caches = value.caches || value.definitions || [];
      for (const event of value.events || []) {
        for (const cache of caches) {
          nodes.add(`event:${event}`);
          nodes.add(`cache:${cache}`);
          edges.push(Object.freeze({
            from: `event:${event}`,
            to: `cache:${cache}`,
            cache,
            observer: value.id,
            mode: value.afterCommit === false
              ? 'immediate'
              : 'after-commit',
          }));
        }
      }
    }

    const duplicates = [];
    const seen = new Set();
    for (const edge of edges) {
      const key = `${edge.from}|${edge.to}|${edge.mode}`;
      if (seen.has(key)) duplicates.push(edge);
      seen.add(key);
    }

    return Object.freeze({
      ok: true,
      nodes: Object.freeze([...nodes].sort()),
      edges: Object.freeze(edges),
      duplicates: Object.freeze(duplicates),
    });
  }
}

export default CacheInvalidationGraph;
