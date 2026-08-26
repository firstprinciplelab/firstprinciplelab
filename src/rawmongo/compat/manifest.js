'use strict';

function valueKind(value) {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'array';
  return typeof value;
}

function descriptorShape(target, name) {
  const descriptor = Object.getOwnPropertyDescriptor(target, name);
  if (!descriptor) return null;
  const kind = descriptor.get
    ? 'getter'
    : descriptor.set
      ? 'setter'
      : valueKind(descriptor.value);
  return Object.freeze({
    kind,
    enumerable: descriptor.enumerable,
    configurable: descriptor.configurable,
    writable: Object.hasOwn(descriptor, 'writable') ? descriptor.writable : undefined,
    length: typeof descriptor.value === 'function' ? descriptor.value.length : undefined,
  });
}

function classShape(value) {
  if (typeof value !== 'function' || !value.prototype) return null;

  const prototype = Object.create(null);
  for (const name of Object.getOwnPropertyNames(value.prototype).sort()) {
    if (name === 'constructor') continue;
    prototype[name] = descriptorShape(value.prototype, name);
  }

  const statics = Object.create(null);
  for (const name of Object.getOwnPropertyNames(value).sort()) {
    if (['length', 'name', 'prototype', 'arguments', 'caller'].includes(name)) continue;
    statics[name] = descriptorShape(value, name);
  }

  return Object.freeze({
    name: value.name || null,
    length: value.length,
    prototype: Object.freeze(prototype),
    statics: Object.freeze(statics),
  });
}

/**
 * Capture the additive public compatibility contract for a RawMongo module.
 * The shape intentionally matches the uploaded v1 baseline fixture while the
 * comparison routine also accepts the early array-form enterprise manifest.
 */
export function captureRawMongoSurface(moduleNamespace) {
  const exportsShape = Object.create(null);
  for (const name of Object.keys(moduleNamespace || {}).sort()) {
    const value = moduleNamespace[name];
    exportsShape[name] = Object.freeze({
      kind: valueKind(value),
      class: classShape(value),
    });
  }

  return Object.freeze({
    schemaVersion: 1,
    module: 'rawmongo',
    exports: Object.freeze(exportsShape),
  });
}

function normalizeManifestExports(manifest) {
  const source = manifest?.exports;
  if (Array.isArray(source)) {
    const output = new Map();
    for (const entry of source) {
      if (!entry?.name) continue;
      const prototype = Object.create(null);
      for (const method of entry.methods || []) {
        prototype[method.name] = {
          kind: method.kind === 'method' ? 'function' : method.kind,
          length: method.length,
        };
      }
      output.set(entry.name, {
        kind: entry.type,
        class: entry.type === 'function'
          ? { name: entry.className || null, length: entry.length, prototype, statics: {} }
          : null,
      });
    }
    return output;
  }

  return new Map(Object.entries(source || {}));
}

function compareDescriptor(path, before, after, changed) {
  if (!after) {
    changed.push({ path, before: before?.kind || 'present', after: 'missing' });
    return;
  }
  if (before?.kind !== undefined && after.kind !== before.kind) {
    changed.push({ path, before: before.kind, after: after.kind });
  }
  if (before?.length !== undefined && after.length !== before.length) {
    changed.push({ path: `${path}.length`, before: before.length, after: after.length });
  }
}

/**
 * Compatibility is deliberately additive: new exports, methods and statics are
 * allowed, but an existing export cannot disappear or change callable shape.
 */
export function compareRawMongoSurface(baseline, current) {
  const expected = normalizeManifestExports(baseline);
  const actual = normalizeManifestExports(current);
  const missing = [];
  const changed = [];

  for (const [name, before] of expected) {
    const after = actual.get(name);
    if (!after) {
      missing.push(name);
      continue;
    }

    if (after.kind !== before.kind) {
      changed.push({ path: name, before: before.kind, after: after.kind });
      continue;
    }

    if (!before.class) continue;
    if (!after.class) {
      changed.push({ path: name, before: 'class/function', after: 'non-class function' });
      continue;
    }

    if (before.class.length !== undefined && after.class.length !== before.class.length) {
      changed.push({
        path: `${name}.length`,
        before: before.class.length,
        after: after.class.length,
      });
    }

    for (const [methodName, descriptor] of Object.entries(before.class.prototype || {})) {
      compareDescriptor(
        `${name}.prototype.${methodName}`,
        descriptor,
        after.class.prototype?.[methodName],
        changed,
      );
    }

    for (const [staticName, descriptor] of Object.entries(before.class.statics || {})) {
      compareDescriptor(
        `${name}.${staticName}`,
        descriptor,
        after.class.statics?.[staticName],
        changed,
      );
    }
  }

  return Object.freeze({
    ok: missing.length === 0 && changed.length === 0,
    missing: Object.freeze(missing),
    changed: Object.freeze(changed),
    added: Object.freeze([...actual.keys()].filter((name) => !expected.has(name)).sort()),
  });
}
