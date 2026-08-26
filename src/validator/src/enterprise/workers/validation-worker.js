'use strict';

const { parentPort } = require('node:worker_threads');
const { ValidatorManager } = require('../ValidatorManager');
const { SchemaDefinition } = require('../SchemaDefinition');

const managers = new Map();

function restoreSchema(value) {
  if (value && typeof value === 'object' && value.__rawnodeSchemaDefinition === true) {
    return new SchemaDefinition(value.fields || {}, value.options || {});
  }
  return value;
}

function managerFor(profile, options = {}) {
  const key = JSON.stringify([profile, options]);
  if (!managers.has(key)) managers.set(key, new ValidatorManager({ ...options, profile, worker: { enabled: false } }));
  return managers.get(key);
}

parentPort.on('message', async (message) => {
  const { id, schema, data, context, options } = message;
  try {
    const manager = managerFor(options?.profile || 'strict', options?.manager || {});
    const result = await manager.validateAsync(restoreSchema(schema), data, context, { cooperative: false, sanitize: options?.sanitize });
    parentPort.postMessage({ id, ok: true, result: result.toJSON() });
  } catch (error) {
    parentPort.postMessage({
      id,
      ok: false,
      error: {
        name: error?.name || 'Error',
        message: error?.message || String(error),
        code: error?.code,
        status: error?.status,
        stack: error?.stack,
        details: error?.details,
      },
    });
  }
});


