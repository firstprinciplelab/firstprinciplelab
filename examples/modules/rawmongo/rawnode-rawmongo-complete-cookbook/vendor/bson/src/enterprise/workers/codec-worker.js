'use strict';

const { parentPort } = require('node:worker_threads');
const { createBSON } = require('../foundation/BsonRuntime');
const { EJSON } = require('../../extented-json');


function packGraph(root) {
  const seen = new Map();
  function pack(value) {
    if (value === null || value === undefined) return value;
    const type = typeof value;
    if (type === 'string' || type === 'number' || type === 'boolean') return value;
    if (type === 'bigint') return { __rawnodeBsonPacked: 'bigint', value: String(value) };
    if (type !== 'object') return value;
    if (seen.has(value)) throw new Error('Cannot pack circular BSON worker result');
    if (typeof value._bsontype === 'string') {
      return { __rawnodeBsonPacked: 'bson', value: EJSON.serialize(value, { relaxed: false }) };
    }
    if (value instanceof Date) return { __rawnodeBsonPacked: 'date', value: value.getTime() };
    if (value instanceof RegExp) return { __rawnodeBsonPacked: 'regexp', source: value.source, flags: value.flags };
    if (Buffer.isBuffer(value)) {
      return { __rawnodeBsonPacked: 'buffer', value: new Uint8Array(value.buffer.slice(value.byteOffset, value.byteOffset + value.byteLength)) };
    }
    if (value instanceof Uint8Array) {
      return { __rawnodeBsonPacked: 'uint8array', value: new Uint8Array(value.buffer.slice(value.byteOffset, value.byteOffset + value.byteLength)) };
    }
    seen.set(value, true);
    if (Array.isArray(value)) {
      const output = value.map(pack);
      seen.delete(value);
      return output;
    }
    const output = Object.getPrototypeOf(value) === null
      ? { __rawnodeBsonPacked: 'null-object', value: Object.create(null) }
      : {};
    const target = output.__rawnodeBsonPacked ? output.value : output;
    for (const key of Object.keys(value)) target[key] = pack(value[key]);
    seen.delete(value);
    return output;
  }
  return pack(root);
}

const runtimes = new Map();
function runtime(profile) {
  const key = typeof profile === 'string' ? profile : JSON.stringify(profile || 'compat');
  let value = runtimes.get(key);
  if (!value) {
    value = createBSON({ profile: profile || 'compat', workers: { enabled: false } });
    runtimes.set(key, value);
  }
  return value;
}

parentPort.on('message', async (message) => {
  const { id, operation, payload, options, profile, encoding } = message;
  try {
    const bson = runtime(profile);
    if (operation === 'serialize') {
      const document = encoding === 'ejson' ? EJSON.parse(payload, { relaxed: false }) : payload;
      const output = bson.serialize(document, options || {});
      const exact = output.buffer.slice(output.byteOffset, output.byteOffset + output.byteLength);
      parentPort.postMessage({ id, ok: true, payload: exact }, [exact]);
      return;
    }
    if (operation === 'deserialize') {
      const input = new Uint8Array(payload);
      const result = bson.deserialize(input, options || {});
      parentPort.postMessage({ id, ok: true, payload: packGraph(result), encoding: 'graph' });
      return;
    }
    throw new Error(`Unknown BSON worker operation: ${operation}`);
  } catch (error) {
    parentPort.postMessage({
      id,
      ok: false,
      error: {
        name: error?.name || 'Error',
        message: error?.message || String(error),
        code: error?.code,
        stack: error?.stack,
      },
    });
  }
});
