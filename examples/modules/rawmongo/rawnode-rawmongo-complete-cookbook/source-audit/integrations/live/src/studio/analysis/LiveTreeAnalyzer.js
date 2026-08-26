'use strict';
import { freeze } from '../support/index.js';

export class LiveTreeAnalyzer {
  analyze(definition, registry = null) {
    const errors = [];
    const warnings = [];
    const children = [];
    const seen = new Set();
    for (const child of definition.children || []) {
      const normalized = typeof child === 'string' ? { component: child, key: null } : { ...(child || {}) };
      const identity = normalized.component || normalized.name || normalized.id;
      const key = normalized.key || null;
      if (!identity) { errors.push({ code: 'child_identity_missing' }); continue; }
      if (!key && definition.security?.strictKeys !== false) warnings.push({ code: 'child_key_missing', child: identity });
      if (key && seen.has(String(key))) errors.push({ code: 'duplicate_child_key', key });
      if (key) seen.add(String(key));
      if (registry && !registry.has(identity)) warnings.push({ code: 'child_definition_missing', child: identity });
      children.push(freeze({ component: identity, key, props: normalized.props || {} }));
    }
    if (children.length > (definition.limits?.maxChildren || 1000)) errors.push({ code: 'children_limit_exceeded', count: children.length });
    return freeze({ children, errors, warnings, ok: errors.length === 0 });
  }
}
export default LiveTreeAnalyzer;
