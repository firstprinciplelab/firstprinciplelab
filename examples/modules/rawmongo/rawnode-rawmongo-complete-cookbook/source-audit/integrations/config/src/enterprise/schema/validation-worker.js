'use strict';

import { parentPort } from 'node:worker_threads';
import { validateSchemaSnapshot } from './SchemaCompiler.js';

parentPort.on('message', (message) => {
  const { id, snapshot, schema, options } = message || {};
  try {
    const result = validateSchemaSnapshot(snapshot, schema, options || {});
    parentPort.postMessage({ id, ok: true, result });
  } catch (error) {
    parentPort.postMessage({ id, ok: false, error: { name: error?.name, message: error?.message, code: error?.code, stack: error?.stack } });
  }
});
