'use strict';

const { BLOCKED_KEYS } = require('../constants');
const { ValidationLimitError, ValidationConfigurationError } = require('../errors');
const { byteLength } = require('../support');

class InputGuard {
  constructor(configuration) {
    this.configuration = configuration;
    this.limits = configuration?.get?.('limits', {}) || {};
    this.blockedKeyPolicy = configuration?.get?.('security.blockedKeyPolicy', 'strip') || 'strip';
    this.getterPolicy = configuration?.get?.('security.getterPolicy', 'allow') || 'allow';
    this.cyclePolicy = configuration?.get?.('security.cyclePolicy', 'allow') || 'allow';
    this.unicodePolicy = configuration?.get?.('security.unicode', 'allow') || 'allow';
  }

  scan(input) {
    const state = {
      keys: 0,
      arrayItems: 0,
      stringBytes: 0,
      inputBytes: 0,
      maxDepthSeen: 0,
      cycles: 0,
      blockedKeys: [],
      getters: [],
      unicode: { policy: this.unicodePolicy, normalization: 'NFKC', changes: 0, paths: [] },
    };
    const seen = new WeakSet();
    this._walk(input, [], 0, state, seen);
    return state;
  }

  _walk(value, path, depth, state, seen) {
    if (depth > Number(this.limits.maxDepth)) throw new ValidationLimitError('maxDepth', depth, this.limits.maxDepth);
    state.maxDepthSeen = Math.max(state.maxDepthSeen, depth);

    if (typeof value === 'string') {
      const bytes = byteLength(value);
      state.stringBytes += bytes;
      state.inputBytes += bytes;
      if (bytes > Number(this.limits.maxStringBytes)) throw new ValidationLimitError('maxStringBytes', bytes, this.limits.maxStringBytes);
      if (state.inputBytes > Number(this.limits.maxInputBytes)) throw new ValidationLimitError('maxInputBytes', state.inputBytes, this.limits.maxInputBytes);
      this._inspectUnicode(value, path, state);
      return;
    }
    if (Buffer.isBuffer(value) || value instanceof Uint8Array) {
      state.inputBytes += value.byteLength;
      if (state.inputBytes > Number(this.limits.maxInputBytes)) throw new ValidationLimitError('maxInputBytes', state.inputBytes, this.limits.maxInputBytes);
      return;
    }
    if (value == null || typeof value !== 'object') {
      state.inputBytes += 8;
      if (state.inputBytes > Number(this.limits.maxInputBytes)) throw new ValidationLimitError('maxInputBytes', state.inputBytes, this.limits.maxInputBytes);
      return;
    }
    if (seen.has(value)) {
      state.cycles++;
      if (this.cyclePolicy === 'error') throw new ValidationLimitError('cycles', state.cycles, 0);
      return;
    }
    seen.add(value);

    if (Array.isArray(value)) {
      state.arrayItems += value.length;
      const maxArrayItems = Number(this.limits.maxArrayItems);
      if (value.length > maxArrayItems) throw new ValidationLimitError('maxArrayItems', value.length, maxArrayItems);
      if (state.arrayItems > maxArrayItems) throw new ValidationLimitError('maxArrayItems', state.arrayItems, maxArrayItems);
      for (let index = 0; index < value.length; index++) this._walk(value[index], [...path, index], depth + 1, state, seen);
      return;
    }

    const descriptors = Object.getOwnPropertyDescriptors(value);
    const keys = Object.keys(descriptors);
    state.keys += keys.length;
    if (state.keys > Number(this.limits.maxKeys)) throw new ValidationLimitError('maxKeys', state.keys, this.limits.maxKeys);
    state.inputBytes += keys.reduce((total, key) => total + Buffer.byteLength(key), 0);
    if (state.inputBytes > Number(this.limits.maxInputBytes)) throw new ValidationLimitError('maxInputBytes', state.inputBytes, this.limits.maxInputBytes);

    for (const key of keys) {
      const childPath = [...path, key];
      this._inspectUnicode(key, childPath, state, { key: true });
      if (BLOCKED_KEYS.has(key)) {
        state.blockedKeys.push(childPath);
        if (this.blockedKeyPolicy === 'error') throw new ValidationConfigurationError(`Blocked input key [${childPath.join('.')}].`, { path: childPath });
        continue;
      }
      const descriptor = descriptors[key];
      if (typeof descriptor.get === 'function' || typeof descriptor.set === 'function') {
        state.getters.push(childPath);
        if (this.getterPolicy === 'reject') throw new ValidationConfigurationError(`Accessor properties are not allowed in validation input [${childPath.join('.')}].`, { path: childPath });
        if (this.getterPolicy === 'skip') continue;
      }
      let child;
      try { child = descriptor.value !== undefined || 'value' in descriptor ? descriptor.value : value[key]; }
      catch (error) {
        if (this.getterPolicy === 'allow') throw error;
        continue;
      }
      this._walk(child, childPath, depth + 1, state, seen);
    }
  }

  _inspectUnicode(value, path, state, options = {}) {
    if (this.unicodePolicy === 'allow' || typeof value !== 'string' || typeof value.normalize !== 'function') return;
    const normalized = value.normalize('NFKC');
    if (normalized === value) return;
    state.unicode.changes++;
    if (state.unicode.paths.length < 256) state.unicode.paths.push({ path: [...path], key: options.key === true });
    if (this.unicodePolicy === 'error') {
      throw new ValidationConfigurationError(
        `Unicode normalization would change validation ${options.key ? 'key' : 'input'} [${path.join('.') || '$'}].`,
        { path: [...path], normalization: 'NFKC', key: options.key === true },
      );
    }
  }
}

module.exports = { InputGuard };
