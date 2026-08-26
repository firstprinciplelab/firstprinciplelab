'use strict';

const api = require('./public-api.cjs');
for (const name of ['describe', 'suite', 'test', 'it', 'beforeAll', 'afterAll', 'beforeEach', 'afterEach', 'fixture', 'expect', 'mock']) {
  if (globalThis[name] === undefined) globalThis[name] = api[name];
}
let ran = false;
async function runNow() {
  if (ran) return;
  ran = true;
  const result = await api.runRegistered();
  if (result?.exitCode) process.exitCode = result.exitCode;
}
process.once('beforeExit', runNow);
module.exports = api;
