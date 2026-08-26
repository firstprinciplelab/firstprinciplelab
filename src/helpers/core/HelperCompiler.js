'use strict';
import { HelperConfigurationError } from '../errors/HelperError.js';
import { estimateBytes } from '../support/safe.js';

export class CompiledHelperTable {
  constructor(values = {}) {
    this.entries = Object.freeze(values.entries || []);
    this.names = values.names || new Map();
    this.aliases = values.aliases || new Map();
    this.order = Object.freeze(values.order || []);
    this.compiledAt = values.compiledAt || Date.now();
    this.generation = values.generation || 1;
    Object.freeze(this);
  }
  slot(name) { const key = String(name); return this.names.get(key) ?? this.names.get(this.aliases.get(key)); }
  get(name) { const slot = this.slot(name); return slot === undefined ? null : this.entries[slot] || null; }
  has(name) { return this.slot(name) !== undefined; }
  snapshot() { return Object.freeze({ helpers: this.entries.length, aliases: this.aliases.size, order: this.order, compiledAt: this.compiledAt, generation: this.generation }); }
}

export class HelperCompiler {
  constructor(options = {}) { this.policy = options.policy || null; this.generation = 0; }
  compile(registry, options = {}) {
    const definitions = registry.list();
    const order = topologicalOrder(definitions, registry, options.validateDependencies ?? registry.policy.profile.validateDependencies);
    const entries = []; const names = new Map(); const aliases = new Map();
    for (const definition of order) {
      const metadataBytes = estimateBytes(definition.toJSON());
      if (metadataBytes > registry.policy.maxMetadataBytes) throw new HelperConfigurationError(`Helper '${definition.name}' metadata exceeds ${registry.policy.maxMetadataBytes} bytes.`, { code: 'HELPER_METADATA_LIMIT', helper: definition.name, details: { metadataBytes } });
      const slot = entries.length;
      const entry = Object.freeze({ slot, definition, handler: definition.handler });
      entries.push(entry); names.set(definition.name, slot);
    }
    // Compile only aliases that the registry actually admitted. Compatibility
    // profiles may preserve an earlier alias after a collision, so declared
    // aliases on an incoming definition are not necessarily active aliases.
    for (const [alias, canonical] of registry.aliases) {
      if (names.has(canonical)) aliases.set(alias, canonical);
    }
    const table = new CompiledHelperTable({ entries, names, aliases, order: order.map((entry) => entry.name), generation: ++this.generation });
    registry.markCompiled();
    if (options.freeze ?? registry.policy.profile.freezeAfterCompile) registry.freeze();
    return table;
  }
}

function topologicalOrder(definitions, registry, validate) {
  const byName = new Map(definitions.map((definition) => [definition.name, definition]));
  const incoming = new Map(definitions.map((definition) => [definition.name, 0]));
  const outgoing = new Map(definitions.map((definition) => [definition.name, new Set()]));
  for (const definition of definitions) {
    for (const dependencyName of definition.dependencies) {
      const canonical = registry.canonical(dependencyName) || dependencyName;
      if (!byName.has(canonical)) {
        if (validate) throw new HelperConfigurationError(`Helper '${definition.name}' depends on missing helper '${dependencyName}'.`, { code: 'HELPER_DEPENDENCY_MISSING', helper: definition.name, details: { dependency: dependencyName } });
        continue;
      }
      if (canonical === definition.name || outgoing.get(canonical).has(definition.name)) continue;
      outgoing.get(canonical).add(definition.name); incoming.set(definition.name, incoming.get(definition.name) + 1);
    }
  }
  const ready = definitions.filter((definition) => incoming.get(definition.name) === 0).sort(compare);
  const output = [];
  while (ready.length) {
    const definition = ready.shift(); output.push(definition);
    for (const dependent of outgoing.get(definition.name)) {
      incoming.set(dependent, incoming.get(dependent) - 1);
      if (incoming.get(dependent) === 0) { ready.push(byName.get(dependent)); ready.sort(compare); }
    }
  }
  if (output.length !== definitions.length) {
    const cycle = definitions.filter((definition) => !output.includes(definition)).map((definition) => definition.name);
    throw new HelperConfigurationError(`Helper dependency cycle detected: ${cycle.join(' -> ')}.`, { code: 'HELPER_DEPENDENCY_CYCLE', details: { cycle } });
  }
  return output;
}
function compare(left, right) { return left.name.localeCompare(right.name); }
export default HelperCompiler;
