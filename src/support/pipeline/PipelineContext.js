'use strict';

import { randomUUID } from 'node:crypto';
import { PipelineAbortedError } from '../errors/SupportError.js';

const MARKER = Symbol.for('rawnode.support.pipeline.context');

export class PipelineContext {
  constructor(input = {}, options = {}) {
    if (input?.[MARKER] === true) return input;
    const source = input && typeof input === 'object' && options.wrapObject !== false ? input : { passable: input };
    this[MARKER] = true;
    this.id = String(source.id || source.requestId || `pipeline-${randomUUID()}`);
    this.name = source.name || options.name || null;
    this.passable = Object.prototype.hasOwnProperty.call(source, 'passable') ? source.passable : input;
    this.app = source.app || source.application || options.app || null;
    this.container = source.container || this.app?.container || options.container || null;
    this.request = source.request || source.req || null;
    this.response = source.response || source.res || null;
    this.socket = source.socket || this.request?.socket || null;
    this.signal = source.signal || this.request?.signal || options.signal || null;
    this.controller = source.controller || options.controller || null;
    this.protocol = source.protocol || options.protocol || null;
    this.route = source.route || options.route || null;
    this.signature = source.signature || options.signature || null;
    this.legacyPassable = source.legacyPassable === true || options.legacyPassable === true;
    this.startedAt = source.startedAt || Date.now();
    this.metadata = { ...(options.metadata || {}), ...(source.metadata || {}) };
    this.values = source.values instanceof Map ? source.values : new Map(Object.entries(source.values || {}));
    for (const [key, value] of Object.entries(source)) if (!(key in this)) this[key] = value;
  }

  get(key, fallback = undefined) { return this.values.has(key) ? this.values.get(key) : fallback; }
  set(key, value) { this.values.set(key, value); return this; }
  has(key) { return this.values.has(key); }
  throwIfAborted(errorFactory = null) {
    if (!this.signal?.aborted) return;
    if (this.signal.reason instanceof Error) throw this.signal.reason;
    if (typeof errorFactory === 'function') throw errorFactory('aborted', 'Pipeline execution was aborted.', { context: this, cause: this.signal.reason });
    throw new PipelineAbortedError('Pipeline execution was aborted.', { cause: this.signal.reason, details: { pipeline: this.name, protocol: this.protocol } });
  }
  snapshot() {
    return Object.freeze({
      id: this.id,
      name: this.name,
      protocol: this.protocol,
      route: this.route?.nameOrSignature || this.route?.name || null,
      startedAt: this.startedAt,
      elapsedMs: Date.now() - this.startedAt,
      aborted: this.signal?.aborted === true,
      metadata: Object.freeze({ ...this.metadata }),
    });
  }
}

export function isPipelineContext(value) { return value?.[MARKER] === true; }
export function createPipelineContext(input, options = {}) { return isPipelineContext(input) ? input : new PipelineContext(input, options); }
export default PipelineContext;
