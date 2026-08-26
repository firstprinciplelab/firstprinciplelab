'use strict';

import { parentPort } from 'node:worker_threads';
import { compileSchema } from '../schema/SchemaCompiler.js';

parentPort.on('message', async (message) => {
  const { id, snapshot, schema, options } = message || {};
  try {
    const compiled = compileSchema(schema, options || {});
    const result = await compiled.validate(snapshot, { ...(options || {}), throw: false });
    parentPort.postMessage({ id, ok: true, result });
  } catch (error) {
    parentPort.postMessage({ id, ok: false, error: { name: error.name, code: error.code, message: error.message, stack: error.stack } });
  }
});
