'use strict';

const TypedArrayPrototypeGetSymbolToStringTag = (() => {
  const descriptor = Object.getOwnPropertyDescriptor(
    Object.getPrototypeOf(Uint8Array.prototype),
    Symbol.toStringTag,
  );
  const getter = descriptor?.get;
  return typeof getter === 'function'
    ? (value) => getter.call(value)
    : (value) => Object.prototype.toString.call(value).slice(8, -1);
})();

function isUint8Array(value) {
  try { return TypedArrayPrototypeGetSymbolToStringTag(value) === 'Uint8Array'; }
  catch { return false; }
}

function isAnyArrayBuffer(value) {
  if (typeof value !== 'object' || value == null) return false;
  const tag = Object.prototype.toString.call(value);
  return tag === '[object ArrayBuffer]' || tag === '[object SharedArrayBuffer]';
}

function isRegExp(value) {
  return value instanceof RegExp || Object.prototype.toString.call(value) === '[object RegExp]';
}

function isMap(value) {
  return value instanceof Map || Object.prototype.toString.call(value) === '[object Map]';
}

function isDate(value) {
  return value instanceof Date || Object.prototype.toString.call(value) === '[object Date]';
}

function defaultInspect(value, _options) {
  return JSON.stringify(value, (_key, child) => {
    if (typeof child === 'bigint') return { $numberLong: `${child}` };
    if (isMap(child)) return Object.fromEntries(child);
    return child;
  });
}

function getStylizeFunction(options) {
  return options != null && typeof options === 'object' && typeof options.stylize === 'function'
    ? options.stylize
    : undefined;
}

module.exports = {
  isUint8Array,
  isAnyArrayBuffer,
  isRegExp,
  isMap,
  isDate,
  defaultInspect,
  getStylizeFunction,
};
