'use strict';

import { flatten, isPlainObject } from '../support/safe.js';

export class ProtocolRouteGroup {
  constructor(options = {}) {
    this.options = normalize(options);
  }

  merge(child = {}) {
    const next = normalize(child);
    return new ProtocolRouteGroup({
      prefix: mergePrefix(this.options.prefix, next.prefix, next.separator || this.options.separator),
      namespace: next.namespace || this.options.namespace,
      middleware: [...this.options.middleware, ...next.middleware],
      name: `${this.options.name}${next.name}`,
      meta: { ...this.options.meta, ...next.meta },
      tags: [...this.options.tags, ...next.tags],
      timeoutMs: next.timeoutMs ?? this.options.timeoutMs,
      concurrency: next.concurrency ?? this.options.concurrency,
      separator: next.separator || this.options.separator,
    });
  }
}

export class ProtocolRouteGroupStack {
  constructor(base = {}) { this.stack = [new ProtocolRouteGroup(base)]; }
  current() { return this.stack[this.stack.length - 1]; }
  run(options, callback) { const group = this.current().merge(options); this.stack.push(group); try { return callback(); } finally { this.stack.pop(); } }
}

function normalize(value) {
  const options = isPlainObject(value) ? value : {};
  return {
    prefix: String(options.prefix || ''),
    namespace: options.namespace ? String(options.namespace) : null,
    middleware: flatten(options.middleware || []),
    name: String(options.name || options.namePrefix || ''),
    meta: isPlainObject(options.meta) ? { ...options.meta } : {},
    tags: flatten(options.tags || []).map(String),
    timeoutMs: options.timeoutMs ?? options.timeout ?? null,
    concurrency: options.concurrency ?? null,
    separator: options.separator || '',
  };
}
function mergePrefix(left, right, separator) {
  if (!left) return right || '';
  if (!right) return left;
  if (separator === '/') return `/${[left, right].map((value) => String(value).replace(/^\/+|\/+$/g, '')).filter(Boolean).join('/')}`;
  return `${left}${separator || ''}${right}`;
}

export default ProtocolRouteGroup;


