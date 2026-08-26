'use strict';

const BLOCKED_KEYS = new Set(['__proto__', 'prototype', 'constructor']);

/**
 * View data sources may be ordinary records or callable records. RawView keeps
 * its helper registry callable so both `view.helpers({...})` and property-based
 * helper lookup remain backward compatible. Functions can own enumerable data
 * properties just like objects, so they must participate in render-data merges.
 */
function isViewDataSource(value) {
  return value !== null && (typeof value === 'object' || typeof value === 'function');
}

function ownDescriptors(source) {
  if (!isViewDataSource(source)) return [];
  return Object.entries(Object.getOwnPropertyDescriptors(source));
}

/**
 * Copy own enumerable values without invoking Object.prototype setters.
 * Dangerous names remain ordinary own data properties, preserving compatibility
 * while preventing prototype mutation.
 */
export function assignViewData(target, source, options = {}) {
  if (!target || typeof target !== 'object' || !isViewDataSource(source)) return target;
  const getterPolicy = options.getterPolicy || 'read';
  const blockedPolicy = options.blockedKeyPolicy || 'define';

  // Null-prototype records have no legacy __proto__ setter. The default policy
  // can therefore use the native C++ fast path without sacrificing protection.
  if (getterPolicy === 'read' && blockedPolicy === 'define' && Object.getPrototypeOf(target) === null) {
    Object.assign(target, source);
    return target;
  }

  for (const [key, descriptor] of ownDescriptors(source)) {
    if (!descriptor.enumerable) continue;
    if (BLOCKED_KEYS.has(key) && blockedPolicy === 'reject') {
      throw Object.assign(new Error(`[rawnode-view] Reserved data key '${key}' is not permitted.`), {
        code: 'VIEW_DATA_KEY_REJECTED',
        key,
      });
    }
    if (BLOCKED_KEYS.has(key) && blockedPolicy === 'skip') continue;

    let value;
    if ('value' in descriptor) value = descriptor.value;
    else if (getterPolicy === 'skip') continue;
    else if (getterPolicy === 'reject') {
      throw Object.assign(new Error(`[rawnode-view] Getter-backed data key '${key}' is not permitted.`), {
        code: 'VIEW_DATA_GETTER_REJECTED',
        key,
      });
    } else value = descriptor.get?.call(source);

    Object.defineProperty(target, key, {
      configurable: true,
      enumerable: true,
      writable: true,
      value,
    });
  }
  return target;
}

export function createViewData(base = null, ...sources) {
  const target = Object.create(base && typeof base === 'object' ? base : null);
  for (const source of sources) assignViewData(target, source);
  return target;
}

export function mergeViewData(...sources) {
  return createViewData(null, ...sources);
}

export { BLOCKED_KEYS as VIEW_BLOCKED_DATA_KEYS };
export default createViewData;
