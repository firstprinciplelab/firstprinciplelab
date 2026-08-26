'use strict';

const { cloneSafe } = require('../../platform/support');

class ValidationDependencyAnalyzer {
  analyze(compiled) {
    const graph = new Map();
    const reverse = new Map();
    const missing = [];
    const cycles = [];
    const known = new Set((compiled?.fields || []).map((field) => field.field));
    for (const field of compiled?.fields || []) {
      const dependencies = new Set();
      for (const operation of field.operations || []) {
        const values = dependencyArguments(operation);
        for (const value of values) dependencies.add(value);
      }
      graph.set(field.field, [...dependencies]);
      for (const dependency of dependencies) {
        if (!known.has(dependency)) missing.push({ field: field.field, dependency });
        const list = reverse.get(dependency) || [];
        list.push(field.field);
        reverse.set(dependency, list);
      }
    }
    const visiting = new Set(); const visited = new Set(); const trail = [];
    const visit = (field) => {
      if (visiting.has(field)) { const index = trail.indexOf(field); cycles.push([...trail.slice(index), field]); return; }
      if (visited.has(field)) return;
      visiting.add(field); trail.push(field);
      for (const dependency of graph.get(field) || []) if (known.has(dependency)) visit(dependency);
      trail.pop(); visiting.delete(field); visited.add(field);
    };
    for (const field of graph.keys()) visit(field);
    return Object.freeze({
      ok: missing.length === 0 && cycles.length === 0,
      graph: Object.freeze(Object.fromEntries([...graph].sort(([a], [b]) => a.localeCompare(b)))),
      reverse: Object.freeze(Object.fromEntries([...reverse].sort(([a], [b]) => a.localeCompare(b)))),
      missing: Object.freeze(cloneSafe(missing)), cycles: Object.freeze(cloneSafe(cycles)),
      issues: Object.freeze([
        ...missing.map((entry) => ({ code: 'VALIDATOR_DEPENDENCY_MISSING', severity: 'warning', ...entry })),
        ...cycles.map((cycle) => ({ code: 'VALIDATOR_DEPENDENCY_CYCLE', severity: 'error', cycle })),
      ]),
    });
  }
}

function dependencyArguments(operation = {}) {
  const args = operation.args || [];
  if (['same', 'different', 'requiredIf', 'requiredUnless', 'after', 'before', 'gtField', 'gteField', 'ltField', 'lteField'].includes(operation.name)) return typeof args[0] === 'string' ? [args[0]] : [];
  if (['requiredWith', 'requiredWithout', 'requiredWithoutAll', 'requiredWithAll'].includes(operation.name)) return args.filter((value) => typeof value === 'string');
  return [];
}

module.exports = { ValidationDependencyAnalyzer, dependencyArguments };
