'use strict';

import {
  UNIVERSAL_BLOCKED_KEYS,
  UNIVERSAL_DEFAULT_LIMITS,
  UNIVERSAL_STATE_ATTRIBUTE,
  UNIVERSAL_DESCRIPTOR_SCRIPT_TYPE,
} from '../constants.js';
import { UniversalViewSerializationError } from '../errors/UniversalViewError.js';
import {
  byteLength,
  cloneSafe,
  deepFreeze,
  escapeAttribute,
  escapeJsonForHtml,
  sha256,
  stableStringify,
  uniqueStrings,
} from '../support/safe.js';

const SECRET_PATTERN = /(?:password|passwd|secret|token|authorization|cookie|session|private[_-]?key|client[_-]?secret|api[_-]?key|pepper|credential)/i;

function pathSegments(path) {
  const segments = String(path || '')
    .split('.')
    .map((part) => part.trim())
    .filter(Boolean);
  for (const segment of segments) {
    if (UNIVERSAL_BLOCKED_KEYS.has(segment)) {
      throw new UniversalViewSerializationError(
        `Unsafe public-state path segment '${segment}'.`,
        {
          code: 'UNIVERSAL_VIEW_PUBLIC_STATE_PATH_KEY',
          details: { path: String(path), segment },
        },
      );
    }
  }
  return segments;
}

function propertyValue(source, key, getterPolicy = 'reject', path = key) {
  const descriptor = Object.getOwnPropertyDescriptor(Object(source), key);
  if (!descriptor) return { present: false, value: undefined };
  if ('value' in descriptor) return { present: true, value: descriptor.value };
  if (getterPolicy === 'ignore') return { present: false, value: undefined };
  if (getterPolicy === 'read' && typeof descriptor.get === 'function') {
    try { return { present: true, value: descriptor.get.call(source) }; }
    catch (cause) {
      throw new UniversalViewSerializationError(
        `Public-state getter failed at '${path}'.`,
        {
          cause,
          code: 'UNIVERSAL_VIEW_PUBLIC_STATE_GETTER_FAILED',
          details: { path },
        },
      );
    }
  }
  throw new UniversalViewSerializationError(
    `Accessor properties are not permitted in public state: '${path}'.`,
    {
      code: 'UNIVERSAL_VIEW_PUBLIC_STATE_ACCESSOR',
      details: { path },
    },
  );
}

function readPath(source, path, getterPolicy) {
  let current = source;
  const trail = [];
  for (const segment of pathSegments(path)) {
    if (current == null) return undefined;
    trail.push(segment);
    const property = propertyValue(
      current,
      segment,
      getterPolicy,
      trail.join('.'),
    );
    if (!property.present) return undefined;
    current = property.value;
  }
  return current;
}

function writePath(target, path, value) {
  const segments = pathSegments(path);
  if (!segments.length) return;
  let cursor = target;
  for (let index = 0; index < segments.length - 1; index++) {
    const segment = segments[index];
    if (!Object.prototype.hasOwnProperty.call(cursor, segment)) {
      cursor[segment] = Object.create(null);
    }
    cursor = cursor[segment];
  }
  cursor[segments[segments.length - 1]] = value;
}

function stripDenied(
  value,
  deny,
  getterPolicy,
  currentPath = '',
  seen = new WeakSet(),
) {
  if (!value || typeof value !== 'object') return value;
  if (seen.has(value)) {
    throw new UniversalViewSerializationError(
      'Cyclic public state is not supported.',
      { code: 'UNIVERSAL_VIEW_CYCLE' },
    );
  }
  seen.add(value);
  try {
    if (Array.isArray(value)) {
      return value.map((item, index) => stripDenied(
        item,
        deny,
        getterPolicy,
        currentPath ? `${currentPath}.${index}` : String(index),
        seen,
      ));
    }
    const output = Object.create(null);
    for (const key of Object.keys(value)) {
      if (UNIVERSAL_BLOCKED_KEYS.has(key)) {
        throw new UniversalViewSerializationError(
          `Unsafe public-state key '${key}'.`,
          {
            code: 'UNIVERSAL_VIEW_PUBLIC_STATE_PATH_KEY',
            details: { path: currentPath ? `${currentPath}.${key}` : key },
          },
        );
      }
      const path = currentPath ? `${currentPath}.${key}` : key;
      if (deny.has(path) || SECRET_PATTERN.test(key)) continue;
      const property = propertyValue(value, key, getterPolicy, path);
      if (!property.present) continue;
      output[key] = stripDenied(
        property.value,
        deny,
        getterPolicy,
        path,
        seen,
      );
    }
    return output;
  } finally {
    seen.delete(value);
  }
}

export class PublicStateSerializer {
  constructor(options = {}) {
    this.options = deepFreeze({
      maxBytes: Number(options.maxBytes) || UNIVERSAL_DEFAULT_LIMITS.maxPublicStateBytes,
      maxDepth: Number(options.maxDepth) || UNIVERSAL_DEFAULT_LIMITS.maxPublicStateDepth,
      maxKeys: Number(options.maxKeys) || UNIVERSAL_DEFAULT_LIMITS.maxPublicStateKeys,
      maxArrayItems: Number(options.maxArrayItems) || UNIVERSAL_DEFAULT_LIMITS.maxPublicStateArrayItems,
      maxStringBytes: Number(options.maxStringBytes) || UNIVERSAL_DEFAULT_LIMITS.maxPublicStateStringBytes,
      deny: Object.freeze(uniqueStrings(options.deny || [], { max: 1_024, maxBytes: 1_024 })),
      rejectSecretLikeKeys: options.rejectSecretLikeKeys === true,
      getterPolicy: ['reject', 'ignore', 'read'].includes(String(options.getterPolicy))
        ? String(options.getterPolicy)
        : 'reject',
    });
  }

  select(source, allow = [], options = {}) {
    const paths = uniqueStrings(allow, { max: this.options.maxKeys, maxBytes: 2_048 });
    if (!paths.length) return Object.create(null);
    const output = Object.create(null);
    for (const path of paths) {
      const value = readPath(source, path, options.getterPolicy || this.options.getterPolicy);
      if (value !== undefined) writePath(output, path, value);
    }
    return this.sanitize(output, options);
  }

  sanitize(value, options = {}) {
    const deny = new Set([...this.options.deny, ...uniqueStrings(options.deny || [], { max: 1_024, maxBytes: 2_048 })]);
    const getterPolicy = options.getterPolicy || this.options.getterPolicy;
    const stripped = stripDenied(value, deny, getterPolicy);
    if (this.options.rejectSecretLikeKeys || options.rejectSecretLikeKeys === true) {
      this._assertNoSecretLikeKeys(value, [], getterPolicy);
    }
    try {
      return cloneSafe(stripped, {
        maxDepth: options.maxDepth || this.options.maxDepth,
        maxKeys: options.maxKeys || this.options.maxKeys,
        maxArrayItems: options.maxArrayItems || this.options.maxArrayItems,
        maxStringBytes: options.maxStringBytes || this.options.maxStringBytes,
      });
    } catch (cause) {
      throw new UniversalViewSerializationError('RawNode Universal View public state could not be serialized safely.', {
        cause,
        code: cause?.code || 'UNIVERSAL_VIEW_PUBLIC_STATE_INVALID',
      });
    }
  }

  serialize(value, options = {}) {
    const sanitized = this.sanitize(value, options);
    const json = stableStringify(sanitized);
    const bytes = byteLength(json);
    const maxBytes = Number(options.maxBytes) || this.options.maxBytes;
    if (bytes > maxBytes) {
      throw new UniversalViewSerializationError(`Public state exceeds ${maxBytes} bytes.`, {
        code: 'UNIVERSAL_VIEW_PUBLIC_STATE_BYTES',
        details: { bytes, maxBytes },
      });
    }
    return deepFreeze({
      value: sanitized,
      json,
      bytes,
      sha256: sha256(json),
    });
  }

  renderScript(value, options = {}) {
    const serialized = value && typeof value === 'object' && typeof value.json === 'string'
      ? value
      : this.serialize(value, options);
    const id = String(options.id || options.descriptorId || '').trim();
    if (!id) throw new UniversalViewSerializationError('Public state script requires a descriptor id.', { code: 'UNIVERSAL_VIEW_STATE_ID_REQUIRED' });
    const nonce = options.nonce ? ` nonce="${escapeAttribute(options.nonce)}"` : '';
    return `<script type="${UNIVERSAL_DESCRIPTOR_SCRIPT_TYPE}" ${UNIVERSAL_STATE_ATTRIBUTE}="${escapeAttribute(id)}" data-rn-state-sha256="${serialized.sha256}"${nonce}>${escapeJsonForHtml(serialized.json)}</script>`;
  }

  _assertNoSecretLikeKeys(value, trail = [], getterPolicy = this.options.getterPolicy, seen = new WeakSet()) {
    if (!value || typeof value !== 'object') return;
    if (seen.has(value)) return;
    seen.add(value);
    try {
      if (Array.isArray(value)) {
        value.forEach((child, index) => this._assertNoSecretLikeKeys(
          child,
          [...trail, String(index)],
          getterPolicy,
          seen,
        ));
        return;
      }
      for (const key of Object.keys(value)) {
        const path = [...trail, key].join('.');
        if (SECRET_PATTERN.test(key)) {
          throw new UniversalViewSerializationError(
            `Secret-like key is not permitted in public state: ${path}.`,
            {
              code: 'UNIVERSAL_VIEW_PUBLIC_STATE_SECRET_KEY',
              details: { path },
            },
          );
        }
        const property = propertyValue(value, key, getterPolicy, path);
        if (property.present) this._assertNoSecretLikeKeys(
          property.value,
          [...trail, key],
          getterPolicy,
          seen,
        );
      }
    } finally {
      seen.delete(value);
    }
  }
}

export default PublicStateSerializer;
