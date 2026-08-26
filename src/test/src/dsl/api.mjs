'use strict';

import { getRegistry } from './registry.mjs';

function registerSuite(mode, name, declaration, options = {}) {
  return getRegistry().describe(name, declaration, { ...options, mode });
}
function testCase(mode, name, handler, options = {}) {
  return getRegistry().test(name, handler, { ...options, mode });
}

export function describe(name, declaration, options) { return registerSuite('normal', name, declaration, options); }
describe.only = (name, declaration, options) => registerSuite('only', name, declaration, options);
describe.skip = (name, declaration, options) => registerSuite('skip', name, declaration, options);
describe.todo = (name, declaration, options) => registerSuite('todo', name, declaration || (() => {}), options);
describe.each = (rows) => (name, declaration, options) => {
  return Array.from(rows || []).map((row, index) => describe(String(name).replace(/%#/g, String(index)), () => declaration(...(Array.isArray(row) ? row : [row])), options));
};

export const suite = describe;

export function test(name, handler, options) { return testCase('normal', name, handler, options); }
test.only = (name, handler, options) => testCase('only', name, handler, options);
test.skip = (name, handler, options) => testCase('skip', name, handler, options);
test.todo = (name, options) => testCase('todo', name, null, options);
test.concurrent = (name, handler, options) => testCase('normal', name, handler, { ...options, concurrent: true });
test.sequential = (name, handler, options) => testCase('normal', name, handler, { ...options, concurrent: false });
test.fails = (name, handler, options) => testCase('normal', name, handler, { ...options, expectedFailure: true });
test.skipIf = (condition) => condition ? test.skip : test;
test.runIf = (condition) => condition ? test : test.skip;
test.each = (rows) => getRegistry().each(rows, 'normal');
test.only.each = (rows) => getRegistry().each(rows, 'only');
test.skip.each = (rows) => getRegistry().each(rows, 'skip');
test.case = (name, handler, options) => getRegistry().testCase(name, handler, options);

export const it = test;

export function beforeAll(handler, options) { return getRegistry().hook('beforeAll', handler, options); }
export function afterAll(handler, options) { return getRegistry().hook('afterAll', handler, options); }
export function beforeEach(handler, options) { return getRegistry().hook('beforeEach', handler, options); }
export function afterEach(handler, options) { return getRegistry().hook('afterEach', handler, options); }
export function fixture(name, factory, options) { return getRegistry().fixture(name, factory, options); }
