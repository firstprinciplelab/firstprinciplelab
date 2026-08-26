'use strict';

function serialize(value) {
  const seen = new WeakSet();
  return JSON.stringify(value, (k, v) => {
    if (typeof v === 'bigint') { return `${v}n`; }
    if (v && typeof v === 'object') {
      if (seen.has(v) === true) { return '[Circular]'; }
      seen.add(v);
      if (v instanceof Map) { return { __type: 'Map', value: Array.from(v.entries()) }; }
      if (v instanceof Set) { return { __type: 'Set', value: Array.from(v.values()) }; }
      if (v instanceof Error) { return { __type: 'Error', name: v.name, message: v.message, stack: v.stack }; }
      if (Buffer.isBuffer(v) === true) { return { __type: 'Buffer', value: v.toString('base64') }; }
    }
    return v;
  }, 2);
}

module.exports = { serialize };
