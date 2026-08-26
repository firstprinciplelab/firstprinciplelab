'use strict';

import assert from 'node:assert/strict';

export { TestApplication, run } from './src/foundation/TestApplication.mjs';
export { runRegistered } from './src/runtime/InlineRunner.mjs';
export { defineConfig, ConfigLoader, DEFAULTS, mergeConfig } from './src/config/index.mjs';
export { describe, suite, test, it, beforeAll, afterAll, beforeEach, afterEach, fixture } from './src/dsl/api.mjs';
export { expect, Expectation } from './src/assertions/expect.mjs';
export { mock, createMock, mockModule, stubTimers } from './src/mocking/facade.mjs';
export { MockSandbox, createMockFunction, FakeClock, EnvironmentSandbox, NetworkGuard } from './src/mocking/index.mjs';
export { SnapshotManager, SnapshotClient, serializeSnapshot } from './src/snapshots/index.mjs';
export { ReporterBus } from './src/reporters/index.mjs';
export * from './src/reporters/index.mjs';
export { FileDiscovery, DependencyGraph, GlobMatcher } from './src/discovery/index.mjs';
export { EventBus } from './src/runtime/EventBus.mjs';
export { EventFactory, RESULT_PROTOCOL_VERSION } from './src/runtime/ResultProtocol.mjs';
export * from './src/runtime/errors.mjs';
export * from './src/harness/index.mjs';
export * from './src/coverage/index.mjs';
export { colors } from './src/integrations/LegacyColors.mjs';
export { benchmark, generateDetailedCoverageReport, generateLCOVReport } from './src/compat/legacyHelpers.mjs';
export { assert };

import * as dsl from './src/dsl/api.mjs';
import { expect } from './src/assertions/expect.mjs';
import { mock, createMock, mockModule, stubTimers } from './src/mocking/facade.mjs';
import { run, TestApplication } from './src/foundation/TestApplication.mjs';
import { runRegistered } from './src/runtime/InlineRunner.mjs';
import { defineConfig } from './src/config/defineConfig.mjs';
import { colors } from './src/integrations/LegacyColors.mjs';
import { benchmark, generateDetailedCoverageReport, generateLCOVReport } from './src/compat/legacyHelpers.mjs';

export const each = dsl.test.each;
export const toMatchSnapshot = (value, name) => expect(value).toMatchSnapshot(name);

const api = Object.freeze({
  ...dsl,
  each: dsl.test.each,
  expect,
  assert,
  mock,
  createMock,
  mockModule,
  stubTimers,
  toMatchSnapshot,
  colors,
  run,
  runRegistered,
  TestApplication,
  defineConfig,
  benchmark,
  generateDetailedCoverageReport,
  generateLCOVReport,
});
export default api;
