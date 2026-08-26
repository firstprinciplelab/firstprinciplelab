'use strict';

import { createHash } from 'node:crypto';
import { describeServiceKey } from '../container/InjectionToken.js';
import { isDependencyDescriptor } from '../container/DependencyDescriptor.js';

function describeDependency(dep) {
  if (isDependencyDescriptor(dep)) {
    if (dep.kind === 'tagged') return `tagged:${String(dep.tag)}`;
    if (dep.kind === 'config') return `config:${String(dep.path)}`;
    if (dep.kind === 'scope-value') return `scope:${String(dep.key)}`;
    if (dep.kind === 'literal') return '[literal]';
    return `${dep.kind}:${describeServiceKey(dep.key ?? dep.resolver?.() ?? '')}`;
  }
  return describeServiceKey(dep);
}

export class ContainerInspector {
  constructor(container) {
    this.container = container;
  }

  list(options = {}) {
    const includeReserved = options.includeReserved !== false;
    const rows = [];

    for (const [key, entry] of this.container.services) {
      rows.push({
        key: describeServiceKey(key),
        rawKey: key,
        kind: entry.kind,
        scope: entry.scope,
        async: entry.async === true,
        owner: entry.owner ? describeServiceKey(entry.owner) : null,
        resolved: entry.finalized === true || Object.prototype.hasOwnProperty.call(entry, 'instance'),
        dependencies: Array.isArray(entry.deps) ? entry.deps.map(describeDependency) : [],
      });
    }

    if (includeReserved) {
      for (const [key, reservation] of this.container._deferredReservations || []) {
        if (this.container.services.has(key)) continue;
        rows.push({
          key: describeServiceKey(key),
          rawKey: key,
          kind: 'deferred',
          scope: null,
          async: true,
          owner: reservation.owner ? describeServiceKey(reservation.owner) : null,
          resolved: false,
          state: reservation.status?.() || reservation.state || 'dormant',
          dependencies: [],
        });
      }
    }

    rows.sort((a, b) => a.key.localeCompare(b.key));
    return rows;
  }

  show(key) {
    const canonical = this.container.canonicalKey(key);
    const entry = this.container.services.get(canonical) || null;
    const aliases = [];
    for (const [alias, target] of this.container.aliases) {
      try {
        if (this.container.canonicalKey(target) === canonical) aliases.push(describeServiceKey(alias));
      } catch {}
    }

    const tags = [];
    for (const [tag, keys] of this.container._tags) {
      if (keys.has(canonical) || keys.has(key)) tags.push(String(tag));
    }

    return {
      requested: describeServiceKey(key),
      canonical: describeServiceKey(canonical),
      bound: !!entry,
      deferred: this.container._deferredReservations?.has(canonical) || false,
      aliases,
      tags,
      entry: entry ? {
        kind: entry.kind,
        scope: entry.scope,
        async: entry.async === true,
        owner: entry.owner ? describeServiceKey(entry.owner) : null,
        dependencies: Array.isArray(entry.deps) ? entry.deps.map(describeDependency) : [],
        finalized: entry.finalized === true,
      } : null,
    };
  }

  graph() {
    const nodes = [];
    const edges = [];

    for (const [key, entry] of this.container.services) {
      const id = describeServiceKey(key);
      nodes.push({ id, scope: entry.scope, kind: entry.kind });
      for (const dep of entry.deps || []) {
        if (isDependencyDescriptor(dep) && ['literal', 'config', 'scope-value'].includes(dep.kind)) continue;
        const target = isDependencyDescriptor(dep) ? dep.key : dep;
        if (target !== undefined) edges.push({ from: id, to: describeServiceKey(target), kind: dep.kind || 'required' });
      }
    }

    return { nodes, edges };
  }

  why(key) {
    const canonical = this.container.canonicalKey(key);
    const wanted = describeServiceKey(canonical);
    const requiredBy = [];

    for (const [parentKey, entry] of this.container.services) {
      for (const dep of entry.deps || []) {
        const target = isDependencyDescriptor(dep) ? dep.key : dep;
        if (target === undefined) continue;
        let depCanonical;
        try { depCanonical = this.container.canonicalKey(target); } catch { depCanonical = target; }
        if (depCanonical === canonical) requiredBy.push(describeServiceKey(parentKey));
      }
    }

    return {
      ...this.show(key),
      service: wanted,
      requiredBy: requiredBy.sort(),
    };
  }

  toDot() {
    const graph = this.graph();
    const escape = (value) => String(value).replace(/\\/g, '\\\\').replace(/"/g, '\\"');
    const lines = ['digraph RawNodeContainer {', '  rankdir=LR;', '  node [shape=box];'];

    for (const node of graph.nodes) {
      const label = `${node.id}\n${node.scope || 'unknown'} / ${node.kind || 'unknown'}`;
      lines.push(`  "${escape(node.id)}" [label="${escape(label)}"];`);
    }
    for (const edge of graph.edges) {
      lines.push(`  "${escape(edge.from)}" -> "${escape(edge.to)}" [label="${escape(edge.kind || 'required')}"];`);
    }
    lines.push('}');
    return `${lines.join('\n')}\n`;
  }

  manifest() {
    const bindings = this.list().map((row) => ({
      key: row.key,
      kind: row.kind,
      scope: row.scope,
      async: row.async,
      owner: row.owner,
      resolved: row.resolved,
      state: row.state || null,
      dependencies: row.dependencies.slice(),
    }));

    const aliases = Array.from(this.container.aliases, ([alias, target]) => ({
      alias: describeServiceKey(alias),
      target: describeServiceKey(target),
    })).sort((a, b) => a.alias.localeCompare(b.alias));

    const tags = Array.from(this.container._tags, ([tag, keys]) => ({
      tag: String(tag),
      services: Array.from(keys, describeServiceKey).sort(),
    })).sort((a, b) => a.tag.localeCompare(b.tag));

    const graph = this.graph();
    const payload = {
      schemaVersion: 1,
      profile: this.container.profile?.name || 'v1',
      registryVersion: this.container._registryVersion || 0,
      compiled: this.container.isCompiled(),
      frozen: this.container.isFrozen(),
      bindings,
      aliases,
      tags,
      graph,
    };

    // The fingerprint intentionally describes only the service graph contract.
    // Runtime state (resolved/cache state, registry counters, compile/freeze state,
    // and deferred loading progress) must not change a deployment fingerprint.
    const structuralPayload = {
      schemaVersion: payload.schemaVersion,
      profile: payload.profile,
      bindings: bindings.map(({ resolved: _resolved, state: _state, ...binding }) => binding),
      aliases,
      tags,
      graph,
    };
    const canonical = JSON.stringify(structuralPayload);

    return {
      ...payload,
      fingerprintMode: 'structural',
      fingerprint: createHash('sha256').update(canonical).digest('hex'),
    };
  }

  snapshot() {
    return {
      profile: this.container.profile?.name || 'v1',
      frozen: this.container.isFrozen(),
      compiled: this.container.isCompiled(),
      serviceCount: this.container.services.size,
      aliasCount: this.container.aliases.size,
      tagCount: this.container._tags.size,
      providerCount: this.container._providers.length,
      bindings: this.list(),
      fingerprint: this.manifest().fingerprint,
      metrics: this.container.metrics.snapshot(),
    };
  }
}

export default ContainerInspector;
