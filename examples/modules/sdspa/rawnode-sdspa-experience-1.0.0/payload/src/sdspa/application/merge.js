'use strict';

import {
  BLOCKED_KEYS,
  clone,
  deepFreeze,
  isPlainObject,
  uniqueByIdentity,
} from './support.js';

export const SDSPA_CLEAR = Symbol.for('RawNode.SDSPA.Clear');

export function clearSdspa() {
  return Object.freeze({ __rawnodeSdspaClear: true });
}

export function isSdspaClear(value) {
  return value === SDSPA_CLEAR
    || (isPlainObject(value) && value.__rawnodeSdspaClear === true);
}

const DEFAULT_APPEND_PATHS = Object.freeze([
  'middleware',
  'assets',
  'modules',
  'regions',
  'tags',
  'integrations',
  'layoutAssets',
]);

export function mergeDescriptorLayers(layers = [], options = {}) {
  const appendPaths = new Set([
    ...DEFAULT_APPEND_PATHS,
    ...(options.appendPaths || []),
  ]);
  const value = Object.create(null);
  const origins = Object.create(null);
  const appliedLayers = [];

  for (const entry of layers) {
    if (!entry || !isPlainObject(entry.value)) continue;
    const source = String(entry.name || `layer-${appliedLayers.length + 1}`);
    applyObject(value, entry.value, '', source, origins, appendPaths);
    appliedLayers.push(Object.freeze({
      name: source,
      precedence: Number(entry.precedence || appliedLayers.length),
    }));
  }

  return deepFreeze({
    value,
    origins,
    layers: appliedLayers,
  });
}

function applyObject(target, source, parentPath, sourceName, origins, appendPaths) {
  for (const [key, incoming] of Object.entries(source)) {
    if (BLOCKED_KEYS.has(key) || incoming === undefined) continue;
    const fieldPath = parentPath ? `${parentPath}.${key}` : key;

    if (isSdspaClear(incoming)) {
      target[key] = null;
      origins[fieldPath] = origin(sourceName, 'clear', null);
      continue;
    }

    if (Array.isArray(incoming)) {
      if (appendPaths.has(fieldPath) || appendPaths.has(key)) {
        const previous = Array.isArray(target[key]) ? target[key] : [];
        target[key] = uniqueByIdentity([...previous, ...incoming.map(clone)]);
        origins[fieldPath] = origin(sourceName, 'append', target[key]);
      } else {
        target[key] = incoming.map(clone);
        origins[fieldPath] = origin(sourceName, 'replace', target[key]);
      }
      continue;
    }

    if (isPlainObject(incoming)) {
      if (!isPlainObject(target[key])) target[key] = Object.create(null);
      applyObject(target[key], incoming, fieldPath, sourceName, origins, appendPaths);
      if (!origins[fieldPath]) origins[fieldPath] = origin(sourceName, 'merge', target[key]);
      continue;
    }

    target[key] = incoming;
    origins[fieldPath] = origin(sourceName, 'replace', incoming);
  }
}

function origin(source, action, value) {
  return Object.freeze({ source, action, value: clone(value) });
}

export default mergeDescriptorLayers;
