'use strict';

const BLOCKED_KEYS = new Set(['__proto__', 'prototype', 'constructor']);

function typeName(value) {
  return value?.constructor?.name || Object.prototype.toString.call(value).slice(8, -1);
}

function symbolLabel(symbol) {
  const globalKey = Symbol.keyFor(symbol);
  return globalKey === undefined
    ? `Symbol(${symbol.description || ''})`
    : `Symbol.for(${globalKey})`;
}

function readProperty(object, key) {
  try { return object[key]; }
  catch (error) { return { $type: 'GetterError', message: error?.message || String(error) }; }
}

export function normalizeSnapshot(value, options = {}) {
  const seen = new Map();
  let nextId = 1;
  const maxDepth = options.maxDepth ?? 64;
  const maxItems = options.maxItems ?? 100_000;
  let items = 0;

  const visit = (input, depth) => {
    if (++items > maxItems) return { $truncated: 'maxItems' };
    if (depth > maxDepth) return { $truncated: 'maxDepth' };
    if (input === undefined) return { $type: 'Undefined' };
    if (typeof input === 'bigint') return { $type: 'BigInt', value: String(input) };
    if (typeof input === 'symbol') return { $type: 'Symbol', value: input.description || '' };
    if (typeof input === 'function') return { $type: 'Function', name: input.name || 'anonymous', length: input.length };
    if (typeof input === 'number' && !Number.isFinite(input)) return { $type: 'Number', value: String(input) };
    if (Object.is(input, -0)) return { $type: 'Number', value: '-0' };
    if (input === null || typeof input !== 'object') return input;

    if (seen.has(input)) return { $ref: seen.get(input) };
    const id = nextId++;
    seen.set(input, id);

    if (input instanceof Date) return { $id: id, $type: 'Date', value: Number.isNaN(input.getTime()) ? 'Invalid Date' : input.toISOString() };
    if (input instanceof RegExp) return { $id: id, $type: 'RegExp', source: input.source, flags: input.flags, lastIndex: input.lastIndex };
    if (input instanceof Error) {
      const output = { $id: id, $type: 'Error', name: input.name, message: input.message };
      if (input.code !== undefined) output.code = visit(input.code, depth + 1);
      if (input.cause !== undefined) output.cause = visit(input.cause, depth + 1);
      for (const key of Object.keys(input).sort()) if (!BLOCKED_KEYS.has(key) && !(key in output)) output[key] = visit(input[key], depth + 1);
      return output;
    }
    if (typeof Buffer !== 'undefined' && Buffer.isBuffer(input)) return { $id: id, $type: 'Buffer', encoding: 'base64', value: input.toString('base64') };
    if (ArrayBuffer.isView(input)) {
      return { $id: id, $type: typeName(input), values: Array.from(input, (item) => visit(item, depth + 1)) };
    }
    if (input instanceof ArrayBuffer) return { $id: id, $type: 'ArrayBuffer', encoding: 'base64', value: Buffer.from(input).toString('base64') };
    if (input instanceof Map) {
      const entries = Array.from(input.entries(), ([key, item]) => [visit(key, depth + 1), visit(item, depth + 1)]);
      entries.sort((a, b) => JSON.stringify(a[0]).localeCompare(JSON.stringify(b[0])));
      return { $id: id, $type: 'Map', entries };
    }
    if (input instanceof Set) {
      const values = Array.from(input, (item) => visit(item, depth + 1));
      values.sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));
      return { $id: id, $type: 'Set', values };
    }
    if (Array.isArray(input)) {
      const values = [];
      for (let index = 0; index < input.length; index++) {
        values.push(Object.prototype.hasOwnProperty.call(input, index) ? visit(input[index], depth + 1) : { $type: 'Empty' });
      }
      const properties = Object.create(null);
      for (const key of Object.keys(input).filter((key) => !/^\d+$/.test(key)).sort()) {
        if (!BLOCKED_KEYS.has(key)) properties[key] = visit(readProperty(input, key), depth + 1);
      }
      const symbols = Object.getOwnPropertySymbols(input)
        .map((key, index) => ({ key, label: symbolLabel(key), index }))
        .sort((a, b) => a.label.localeCompare(b.label) || a.index - b.index)
        .map(({ key, label }) => ({ key: label, value: visit(readProperty(input, key), depth + 1) }));
      const output = { $id: id, $type: 'Array', values };
      if (Object.keys(properties).length) output.properties = properties;
      if (symbols.length) output.symbols = symbols;
      return output;
    }

    const output = { $id: id, $type: typeName(input), properties: Object.create(null) };
    for (const key of Object.getOwnPropertyNames(input).sort()) {
      if (BLOCKED_KEYS.has(key)) continue;
      output.properties[key] = visit(readProperty(input, key), depth + 1);
    }
    const symbols = Object.getOwnPropertySymbols(input)
      .map((key, index) => ({ key, label: symbolLabel(key), index }))
      .sort((a, b) => a.label.localeCompare(b.label) || a.index - b.index)
      .map(({ key, label }) => ({ key: label, value: visit(readProperty(input, key), depth + 1) }));
    if (symbols.length) output.symbols = symbols;
    return output;
  };

  return visit(value, 0);
}

export function serializeSnapshot(value, options = {}) {
  return JSON.stringify(normalizeSnapshot(value, options), null, 2);
}
