'use strict';

import { redact } from '../support/index.js';

export class CacheInvalidationPlanner {
  plan(subject, variables = {}, options = {}) {
    const graph = options?.edges
      ? options
      : options?.graph || null;

    if (typeof subject === 'string' && graph) {
      const event = subject.startsWith('event:')
        ? subject.slice(6)
        : subject;
      const from = `event:${event}`;
      const matches = (graph.edges || [])
        .filter((edge) => edge.from === from)
        .map((edge) => Object.freeze({
          cache: edge.cache || String(edge.to || '').replace(/^cache:/, ''),
          mode: edge.mode || 'definition',
          observer: edge.observer || null,
        }));
      return Object.freeze({
        ok: true,
        event,
        affected: Object.freeze(matches),
        payload: redact(variables),
        apply: false,
      });
    }

    const value = subject?.definition || subject || {};
    const Target = subject?.target || subject;
    let tags = value.tags || [];
    try {
      if (typeof Target?.tagsFor === 'function') {
        tags = Target.tagsFor(variables);
      }
    } catch {}

    return Object.freeze({
      ok: true,
      cache: value.id || null,
      store: value.store || 'app',
      namespace: value.namespace || value.id || null,
      tags: Object.freeze([...tags]),
      operation: options.operation || 'flush-tags',
      reason: options.reason || null,
      sourceEvents: Object.freeze([...(value.invalidateOn || [])]),
      apply: options.apply === true,
    });
  }
}

export default CacheInvalidationPlanner;
