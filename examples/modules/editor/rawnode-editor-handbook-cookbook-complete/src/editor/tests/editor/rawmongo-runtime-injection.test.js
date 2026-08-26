'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';

import {
  configureRawMongoRuntime,
  rawMongoAvailable,
  rawMongoRuntimeDiagnostics,
  requireRawMongo,
} from '../../src/editor/storage/RawMongoRuntime.js';

class InjectedMongo {
  static collection() { return {}; }
  static async ping() { return { ok: 1 }; }
  static async transaction(callback) { return callback({}); }
}

test('explicit RawMongo injection recovers a package-isolated editor runtime', () => {
  configureRawMongoRuntime({ Mongo: InjectedMongo }, {
    source: 'test:container:Mongo',
    replace: true,
  });

  assert.equal(rawMongoAvailable(), true);
  assert.equal(requireRawMongo(), InjectedMongo);
  assert.equal(rawMongoRuntimeDiagnostics().source, 'test:container:Mongo');
});
