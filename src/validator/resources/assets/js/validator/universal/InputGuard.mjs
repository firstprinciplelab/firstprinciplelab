'use strict';

import { BLOCKED_KEYS, byteLength } from './support.mjs';
import { UniversalValidationConfigurationError, UniversalValidationLimitError } from './errors.mjs';

const DEFAULT_LIMITS = Object.freeze({ maxDepth: 32, maxKeys: 10_000, maxArrayItems: 100_000, maxStringBytes: 2 * 1024 * 1024, maxInputBytes: 16 * 1024 * 1024 });

export class UniversalInputGuard {
  constructor(options = {}) {
    this.limits = Object.freeze({ ...DEFAULT_LIMITS, ...(options.limits || {}) });
    this.blockedKeyPolicy = options.blockedKeyPolicy || options.security?.blockedKeyPolicy || 'error';
    this.getterPolicy = options.getterPolicy || options.security?.getterPolicy || 'reject';
    this.cyclePolicy = options.cyclePolicy || options.security?.cyclePolicy || 'error';
    this.unicode = options.unicode || options.security?.unicode || 'observe';
    this.normalization = options.normalization || options.security?.normalization || 'NFC';
  }

  scan(input) {
    const state = { keys: 0, arrayItems: 0, stringBytes: 0, inputBytes: 0, maxDepthSeen: 0, cycles: 0, blockedKeys: [], getters: [], unicodeIssues: [] };
    this.walk(input, [], 0, state, new WeakSet());
    return Object.freeze({ ...state, blockedKeys: Object.freeze(state.blockedKeys), getters: Object.freeze(state.getters), unicodeIssues: Object.freeze(state.unicodeIssues) });
  }

  walk(value, path, depth, state, seen) {
    const limits = this.limits;
    if (depth > Number(limits.maxDepth)) throw new UniversalValidationLimitError('maxDepth', depth, limits.maxDepth);
    state.maxDepthSeen = Math.max(state.maxDepthSeen, depth);
    if (typeof value === 'string') {
      const bytes = byteLength(value); state.stringBytes += bytes; state.inputBytes += bytes;
      if (bytes > Number(limits.maxStringBytes)) throw new UniversalValidationLimitError('maxStringBytes', bytes, limits.maxStringBytes, { details: { path } });
      this.enforceInputBytes(state);
      this.inspectUnicode(value, path, state);
      return;
    }
    if (value instanceof ArrayBuffer || ArrayBuffer.isView(value)) { state.inputBytes += value.byteLength; this.enforceInputBytes(state); return; }
    if (value == null || typeof value !== 'object') { state.inputBytes += 8; this.enforceInputBytes(state); return; }
    if (seen.has(value)) {
      state.cycles++;
      if (this.cyclePolicy === 'error') throw new UniversalValidationConfigurationError(`Circular input detected at [${path.join('.')}].`, { code: 'VALIDATION_INPUT_CYCLE', details: { path } });
      return;
    }
    seen.add(value);
    if (Array.isArray(value)) {
      state.arrayItems += value.length;
      if (value.length > Number(limits.maxArrayItems) || state.arrayItems > Number(limits.maxArrayItems)) throw new UniversalValidationLimitError('maxArrayItems', state.arrayItems, limits.maxArrayItems, { details: { path } });
      for (let index = 0; index < value.length; index++) this.walk(value[index], [...path, index], depth + 1, state, seen);
      return;
    }
    const descriptors = Object.getOwnPropertyDescriptors(value);
    const keys = Object.keys(descriptors);
    state.keys += keys.length;
    if (state.keys > Number(limits.maxKeys)) throw new UniversalValidationLimitError('maxKeys', state.keys, limits.maxKeys, { details: { path } });
    for (const key of keys) state.inputBytes += byteLength(key);
    this.enforceInputBytes(state);
    for (const key of keys) {
      const childPath = [...path, key];
      if (BLOCKED_KEYS.has(key)) {
        state.blockedKeys.push(childPath);
        if (this.blockedKeyPolicy === 'error') throw new UniversalValidationConfigurationError(`Blocked input key [${childPath.join('.')}].`, { code: 'VALIDATION_BLOCKED_KEY', details: { path: childPath } });
        continue;
      }
      const descriptor = descriptors[key];
      if (typeof descriptor.get === 'function' || typeof descriptor.set === 'function') {
        state.getters.push(childPath);
        if (this.getterPolicy === 'reject') throw new UniversalValidationConfigurationError(`Accessor input property [${childPath.join('.')}] is not allowed.`, { code: 'VALIDATION_ACCESSOR_REJECTED', details: { path: childPath } });
        if (this.getterPolicy === 'skip') continue;
      }
      let child;
      try { child = 'value' in descriptor ? descriptor.value : value[key]; }
      catch (error) { if (this.getterPolicy === 'allow') throw error; continue; }
      this.walk(child, childPath, depth + 1, state, seen);
    }
  }

  enforceInputBytes(state) {
    if (state.inputBytes > Number(this.limits.maxInputBytes)) throw new UniversalValidationLimitError('maxInputBytes', state.inputBytes, this.limits.maxInputBytes);
  }

  inspectUnicode(value, path, state) {
    if (this.unicode === 'allow' || this.unicode === false) return;
    let kind = null;
    for (let index = 0; index < value.length; index++) {
      const code = value.charCodeAt(index);
      if (code >= 0xD800 && code <= 0xDBFF) {
        const next = value.charCodeAt(index + 1);
        if (!(next >= 0xDC00 && next <= 0xDFFF)) { kind = 'unpaired-high-surrogate'; break; }
        index++;
      } else if (code >= 0xDC00 && code <= 0xDFFF) { kind = 'unpaired-low-surrogate'; break; }
    }
    if (!kind && this.normalization !== 'none' && typeof value.normalize === 'function' && value.normalize(this.normalization) !== value) kind = `not-${this.normalization.toLowerCase()}-normalized`;
    if (!kind) return;
    const issue = Object.freeze({ path: [...path], kind });
    state.unicodeIssues.push(issue);
    if (this.unicode === 'error') throw new UniversalValidationConfigurationError(`Unicode policy rejected [${path.join('.')}]: ${kind}.`, { code: 'VALIDATION_UNICODE_POLICY', details: issue });
  }
}

export default UniversalInputGuard;
