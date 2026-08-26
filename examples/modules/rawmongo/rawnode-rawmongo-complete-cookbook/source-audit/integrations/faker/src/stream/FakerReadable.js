'use strict';

import { Readable } from 'node:stream';
import { FakerSchema } from '../schema/Schema.js';
import { FakerFactory } from '../factory/Factory.js';
import { FakerAbortError, FakerConfigurationError } from '../core/errors.js';
import { ensureNotAborted, immediate, normalizeCount, now } from '../core/utils.js';

function sourceResolver(faker, source) {
  if (source instanceof FakerSchema) return (index) => source.generateAsync(faker, { index });
  if (source instanceof FakerFactory) return (index) => source._makeOneAsync(index, {});
  if (typeof source === 'string') {
    if (faker.factory.has(source)) return (index) => faker.factory.get(source)._makeOneAsync(index, {});
    if (faker.schema.has(source)) return (index) => faker.schema.get(source).generateAsync(faker, { index });
    const callable = faker.resolve(source);
    return () => callable();
  }
  if (typeof source === 'function') return (index) => source({ faker, index, sequence: index });
  if (source && typeof source.generateAsync === 'function') return (index) => source.generateAsync(faker, { index });
  if (source && typeof source.generate === 'function') return (index) => source.generate(faker, { index });
  throw new FakerConfigurationError('Stream source must be a generator function, FakerSchema, or FakerFactory.');
}

export class FakerReadable extends Readable {
  constructor(faker, source, options = {}) {
    super({
      objectMode: options.objectMode !== false,
      highWaterMark: options.highWaterMark ?? faker.options.stream.highWaterMark,
      autoDestroy: true,
      emitClose: true,
    });
    this.faker = faker;
    this.generate = sourceResolver(faker, source);
    this.count = options.count === Infinity ? Infinity : normalizeCount(options.count, 1);
    this.budgetMs = Number(options.budgetMs ?? faker.options.stream.budgetMs);
    this.maxPerSlice = Number(options.maxPerSlice ?? faker.options.stream.maxPerSlice);
    this.signal = options.signal || null;
    this.index = 0;
    this._pumping = false;
    this._ended = false;
    this._onAbort = () => this.destroy(new FakerAbortError(undefined, { cause: this.signal?.reason }));
    if (this.signal) {
      if (this.signal.aborted) this._onAbort();
      else this.signal.addEventListener('abort', this._onAbort, { once: true });
    }
  }

  _read() {
    if (this._pumping || this._ended) return;
    this._pumping = true;
    this._pump().catch((error) => this.destroy(error));
  }

  async _pump() {
    try {
      while (!this._ended && (this.count === Infinity || this.index < this.count)) {
        ensureNotAborted(this.signal);
        const started = now();
        let produced = 0;

        while (
          !this._ended &&
          (this.count === Infinity || this.index < this.count) &&
          produced < this.maxPerSlice &&
          now() - started < this.budgetMs
        ) {
          const index = this.index++;
          const value = await this.generate(index);
          produced++;
          this.faker.metrics.increment('stream_records_total');
          const canContinue = this.push(value);
          if (this.count !== Infinity && this.index >= this.count) {
            this._ended = true;
            this.push(null);
            this.faker.events.dispatch('faker:stream:completed', { count: this.index });
            return;
          }
          if (!canContinue) {
            this.faker.metrics.increment('stream_backpressure_total');
            return;
          }
        }

        if (this.count !== Infinity && this.index >= this.count) {
          this._ended = true;
          this.push(null);
          this.faker.events.dispatch('faker:stream:completed', { count: this.index });
          return;
        }
        await immediate();
      }
    } finally {
      this._pumping = false;
    }
  }

  _destroy(error, callback) {
    this._ended = true;
    if (this.signal) {
      try { this.signal.removeEventListener('abort', this._onAbort); } catch {}
    }
    callback(error);
  }
}

export function createFakerStream(faker, source, options = {}) {
  return new FakerReadable(faker, source, options);
}

export default FakerReadable;
