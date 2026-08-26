import type { Describe, Test, Hook, Fixture } from './index.js';
import type { ExpectStatic } from './matchers.js';
import type { MockFacade } from './mocking.js';

declare global {
  const describe: Describe;
  const suite: Describe;
  const test: Test;
  const it: Test;
  const beforeAll: Hook;
  const afterAll: Hook;
  const beforeEach: Hook;
  const afterEach: Hook;
  const fixture: Fixture;
  const expect: ExpectStatic;
  const mock: MockFacade;
}
export {};
