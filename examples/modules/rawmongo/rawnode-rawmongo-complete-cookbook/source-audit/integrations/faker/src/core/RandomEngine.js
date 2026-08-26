'use strict';

import {
  createHash,
  randomBytes,
  randomInt as cryptoRandomInt,
  randomUUID,
} from 'node:crypto';
import { FakerConfigurationError } from './errors.js';
import { clampInt, stableStringify } from './utils.js';

const UINT32_MAX_PLUS_ONE = 0x1_0000_0000;
const DEFAULT_ALPHANUMERIC = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';

function rotateLeft(value, shift) {
  return ((value << shift) | (value >>> (32 - shift))) >>> 0;
}

function seedWords(seed) {
  const serialized = typeof seed === 'string' ? seed : stableStringify(seed);
  const digest = createHash('sha256').update(serialized || 'rawnode-faker').digest();
  const words = new Uint32Array(4);
  for (let i = 0; i < 4; i++) words[i] = digest.readUInt32LE(i * 4) >>> 0;
  if (words.every((word) => word === 0)) words[0] = 0x9e3779b9;
  return words;
}

function secureUnit() {
  return cryptoRandomInt(0, UINT32_MAX_PLUS_ONE) / UINT32_MAX_PLUS_ONE;
}

function normalizeMode(mode, seed) {
  const value = mode || (seed === undefined ? 'secure' : 'deterministic');
  if (!['secure', 'deterministic', 'hybrid', 'sequence'].includes(value)) {
    throw new FakerConfigurationError(`Unknown random mode "${value}".`, {
      details: { allowed: ['secure', 'deterministic', 'hybrid', 'sequence'] },
    });
  }
  return value;
}

/**
 * Per-instance random engine based on xoshiro128** for deterministic generation.
 * Secure mode delegates to node:crypto. Hybrid mode uses deterministic values but
 * secure identifiers. Sequence mode adds monotonic sequence helpers.
 */
export class RandomEngine {
  constructor(options = {}) {
    this.mode = normalizeMode(options.mode, options.seed);
    this.initialSeed = options.seed ?? `secure:${Date.now()}:${process.pid}`;
    this._state = seedWords(this.initialSeed);
    this._draws = 0;
    this._sequence = clampInt(options.sequenceStart, 0, Number.MIN_SAFE_INTEGER, Number.MAX_SAFE_INTEGER);
  }

  get deterministic() {
    return this.mode !== 'secure';
  }

  next() {
    this._draws++;
    if (this.mode === 'secure') return secureUnit();

    // xoshiro128**
    const s = this._state;
    const result = Math.imul(rotateLeft(Math.imul(s[1], 5) >>> 0, 7), 9) >>> 0;
    const t = (s[1] << 9) >>> 0;

    s[2] ^= s[0];
    s[3] ^= s[1];
    s[1] ^= s[2];
    s[0] ^= s[3];
    s[2] ^= t;
    s[3] = rotateLeft(s[3], 11);

    return result / UINT32_MAX_PLUS_ONE;
  }

  int(min = 0, max = Number.MAX_SAFE_INTEGER) {
    if (typeof min === 'object' && min !== null) {
      const options = min;
      min = options.min ?? 0;
      max = options.max ?? Number.MAX_SAFE_INTEGER;
      if (options.inclusive === true) max = Number(max) + 1;
    }

    const low = Math.ceil(Number(min));
    const high = Math.floor(Number(max));
    if (!Number.isSafeInteger(low) || !Number.isSafeInteger(high) || high <= low) {
      throw new RangeError(`RandomEngine.int requires safe integers with max > min; received ${min}, ${max}.`);
    }

    if (this.mode === 'secure' && high - low <= 0xffff_ffff_ffff) {
      return cryptoRandomInt(low, high);
    }

    return low + Math.floor(this.next() * (high - low));
  }

  float(min = 0, max = 1, decimals = undefined) {
    if (typeof min === 'object' && min !== null) {
      const options = min;
      min = options.min ?? 0;
      max = options.max ?? 1;
      decimals = options.decimals;
    }

    const low = Number(min);
    const high = Number(max);
    if (!Number.isFinite(low) || !Number.isFinite(high) || high < low) {
      throw new RangeError(`RandomEngine.float requires finite bounds with max >= min; received ${min}, ${max}.`);
    }

    const value = low + this.next() * (high - low);
    if (decimals === undefined) return value;
    const places = clampInt(decimals, 6, 0, 15);
    const factor = 10 ** places;
    return Math.round(value * factor) / factor;
  }

  boolean(probability = 0.5) {
    const p = Number(probability);
    if (!Number.isFinite(p) || p < 0 || p > 1) throw new RangeError('Probability must be between 0 and 1.');
    return this.next() < p;
  }

  pick(items) {
    if (!Array.isArray(items) || items.length === 0) {
      throw new FakerConfigurationError('RandomEngine.pick requires a non-empty array.');
    }
    return items[this.int(0, items.length)];
  }

  weighted(items, weightSelector = undefined) {
    if (!Array.isArray(items) || items.length === 0) {
      throw new FakerConfigurationError('RandomEngine.weighted requires a non-empty array.');
    }

    let total = 0;
    const normalized = items.map((entry, index) => {
      const weight = Number(
        weightSelector ? weightSelector(entry, index) :
          (entry && typeof entry === 'object' && 'weight' in entry ? entry.weight : 1)
      );
      if (!Number.isFinite(weight) || weight < 0) {
        throw new FakerConfigurationError('Weighted entries require finite, non-negative weights.');
      }
      total += weight;
      return { entry, weight };
    });

    if (total <= 0) throw new FakerConfigurationError('At least one weighted entry must have a positive weight.');
    let cursor = this.float(0, total);
    for (const item of normalized) {
      cursor -= item.weight;
      if (cursor < 0) {
        return item.entry && typeof item.entry === 'object' && 'value' in item.entry
          ? item.entry.value
          : item.entry;
      }
    }

    const last = normalized.at(-1).entry;
    return last && typeof last === 'object' && 'value' in last ? last.value : last;
  }

  sample(items, count = 1) {
    if (!Array.isArray(items)) throw new FakerConfigurationError('RandomEngine.sample requires an array.');
    const n = clampInt(count, 1, 0, items.length);
    if (n === 0) return [];
    const copy = items.slice();
    for (let i = 0; i < n; i++) {
      const j = this.int(i, copy.length);
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy.slice(0, n);
  }

  shuffle(items) {
    if (!Array.isArray(items)) throw new FakerConfigurationError('RandomEngine.shuffle requires an array.');
    const copy = items.slice();
    for (let i = copy.length - 1; i > 0; i--) {
      const j = this.int(0, i + 1);
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  }

  string(length = 16, characters = DEFAULT_ALPHANUMERIC) {
    const size = clampInt(length, 16, 0, 1_000_000);
    const chars = String(characters || DEFAULT_ALPHANUMERIC);
    if (!chars.length) throw new FakerConfigurationError('RandomEngine.string requires a non-empty character set.');

    let out = '';
    const chunks = [];
    for (let i = 0; i < size; i++) {
      out += chars[this.int(0, chars.length)];
      if (out.length >= 8_192) {
        chunks.push(out);
        out = '';
      }
    }
    chunks.push(out);
    return chunks.join('');
  }

  bytes(length = 16, { secure = this.mode === 'secure' || this.mode === 'hybrid' } = {}) {
    const size = clampInt(length, 16, 0, 16 * 1024 * 1024);
    if (secure) return randomBytes(size);
    const out = Buffer.allocUnsafe(size);
    for (let i = 0; i < size; i++) out[i] = this.int(0, 256);
    return out;
  }

  uuid({ secure = this.mode === 'secure' || this.mode === 'hybrid' } = {}) {
    if (secure && typeof randomUUID === 'function') return randomUUID();
    const bytes = this.bytes(16, { secure: false });
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const hex = bytes.toString('hex');
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  }

  token(length = 32, encoding = 'base64url', options = {}) {
    return this.bytes(length, options).toString(encoding);
  }

  sequence(step = 1) {
    const value = this._sequence;
    this._sequence += Number(step);
    return value;
  }

  fork(label, options = {}) {
    const seed = `${stableStringify(this.initialSeed)}:${String(label)}:${this._draws}`;
    return new RandomEngine({
      mode: options.mode || (this.mode === 'secure' ? 'deterministic' : this.mode),
      seed,
      sequenceStart: options.sequenceStart ?? this._sequence,
    });
  }

  clone() {
    const engine = new RandomEngine({ mode: this.mode, seed: this.initialSeed, sequenceStart: this._sequence });
    engine.restore(this.snapshot());
    return engine;
  }

  reset(seed = this.initialSeed) {
    this.initialSeed = seed;
    this._state = seedWords(seed);
    this._draws = 0;
    this._sequence = 0;
    return this;
  }

  snapshot() {
    return Object.freeze({
      version: 1,
      mode: this.mode,
      seed: this.initialSeed,
      state: Array.from(this._state),
      draws: this._draws,
      sequence: this._sequence,
    });
  }

  restore(snapshot) {
    if (!snapshot || snapshot.version !== 1 || !Array.isArray(snapshot.state) || snapshot.state.length !== 4) {
      throw new FakerConfigurationError('Invalid RandomEngine snapshot.');
    }
    this.mode = normalizeMode(snapshot.mode, snapshot.seed);
    this.initialSeed = snapshot.seed;
    this._state = Uint32Array.from(snapshot.state.map((n) => n >>> 0));
    this._draws = Number(snapshot.draws) || 0;
    this._sequence = Number(snapshot.sequence) || 0;
    return this;
  }
}

export default RandomEngine;
