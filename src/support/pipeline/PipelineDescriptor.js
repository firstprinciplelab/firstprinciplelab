'use strict';

import { PipelineContractError } from '../errors/SupportError.js';
import { isPlainObject, uniqueStrings } from '../safe.js';

export class PipelineDescriptor {
  constructor(input, options = {}) {
    const normalized = normalizeInput(input);
    this.target = normalized.target;
    this.name = String(normalized.name || displayName(normalized.target));
    this.display = String(normalized.display || this.name);
    this.parameters = Object.freeze([...(normalized.parameters || [])]);
    this.protocol = normalized.protocol || options.protocol || null;
    this.method = normalized.method || options.method || 'handle';
    this.signature = normalized.signature || options.signature || 'auto';
    this.timeoutMs = normalized.timeoutMs == null ? null : Math.max(0, Number(normalized.timeoutMs) || 0);
    this.when = typeof normalized.when === 'function' ? normalized.when : normalized.when !== false;
    this.unless = typeof normalized.unless === 'function' ? normalized.unless : normalized.unless === true;
    this.protocols = Object.freeze(uniqueStrings(normalized.protocols));
    this.tags = Object.freeze(uniqueStrings(normalized.tags));
    this.metadata = Object.freeze({ ...(normalized.metadata || {}) });
    this.required = normalized.required !== false;
    Object.freeze(this);
  }

  enabled(context) {
    const include = typeof this.when === 'function' ? this.when(context, this) : this.when !== false;
    const exclude = typeof this.unless === 'function' ? this.unless(context, this) : this.unless === true;
    return include && !exclude;
  }

  toJSON() {
    return {
      name: this.name,
      display: this.display,
      target: typeof this.target === 'string' ? this.target : this.target?.name || this.target?.constructor?.name || typeof this.target,
      parameters: [...this.parameters],
      protocol: this.protocol,
      method: this.method,
      signature: this.signature,
      timeoutMs: this.timeoutMs,
      protocols: [...this.protocols],
      tags: [...this.tags],
      required: this.required,
      metadata: this.metadata,
    };
  }
}

export function normalizePipelineDescriptor(input, options = {}) {
  return input instanceof PipelineDescriptor ? input : new PipelineDescriptor(input, options);
}

function normalizeInput(input) {
  if (typeof input === 'string') {
    const [target, raw] = splitOnce(input, ':');
    return { target, name: target, display: input, parameters: parseParameters(raw) };
  }
  if (typeof input === 'function') return { target: input, name: input.name || 'closure' };
  if (input && typeof input === 'object' && (typeof input.handle === 'function' || typeof input.process === 'function')) {
    if (!isDescriptorObject(input)) return { target: input, name: input.constructor?.name || 'middleware' };
  }
  if (isPlainObject(input)) {
    const target = input.use ?? input.target ?? input.pipe ?? input.middleware ?? input.class ?? input.handler;
    if (target == null) throw new PipelineContractError('Pipeline descriptor requires use, target, pipe, middleware, class, or handler.');
    return {
      ...input,
      target,
      name: input.name || displayName(target),
      parameters: input.parameters || input.params || [],
      timeoutMs: input.timeoutMs ?? input.timeout,
    };
  }
  throw new PipelineContractError('Pipeline entries must be strings, functions, middleware instances, or descriptor objects.');
}

function isDescriptorObject(value) {
  return ['use', 'target', 'pipe', 'middleware', 'class', 'handler', 'signature', 'method', 'parameters', 'params', 'when', 'unless'].some((key) => Object.prototype.hasOwnProperty.call(value, key));
}
function splitOnce(value, separator) { const index = value.indexOf(separator); return index === -1 ? [value, ''] : [value.slice(0, index), value.slice(index + separator.length)]; }
function parseParameters(raw) {
  if (!raw) return [];
  const output = [];
  let current = '';
  let quote = null;
  let escaped = false;
  for (const character of String(raw)) {
    if (escaped) { current += character; escaped = false; continue; }
    if (character === '\\') { escaped = true; continue; }
    if (quote) { if (character === quote) quote = null; else current += character; continue; }
    if (character === '"' || character === "'") { quote = character; continue; }
    if (character === ',') { if (current.trim()) output.push(current.trim()); current = ''; continue; }
    current += character;
  }
  if (current.trim()) output.push(current.trim());
  return output;
}
function displayName(target) { return typeof target === 'string' ? target : target?.name || target?.constructor?.name || 'middleware'; }

export default PipelineDescriptor;
