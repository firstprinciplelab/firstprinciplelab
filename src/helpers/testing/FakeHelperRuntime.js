'use strict';

import { createHelperRuntime } from '../core/HelperRuntime.js';
import { registerFrameworkHelpers } from '../framework/registerFrameworkHelpers.js';
import { FakeApplication } from './FakeApplication.js';

export function createFakeHelperRuntime(options = {}) {
  const app = options.app || new FakeApplication(options.services || {}, options.application || {});
  if (!app.has?.('logger')) app.instance?.('logger', silentLogger());
  const runtime = createHelperRuntime({
    app,
    root: app.rootPath,
    profile: options.profile || 'test',
    locator: options.locator === true,
    metrics: { enabled: options.metrics !== false },
    flightRecorder: { enabled: options.flightRecorder === true, captureArguments: true },
  });
  if (options.builtins !== false) registerFrameworkHelpers(runtime);
  if (options.definitions) runtime.registerMany(options.definitions, { collisionPolicy: 'replace', aliasCollisionPolicy: 'replace' });
  runtime.compile({ freeze: false });
  return runtime;
}

function silentLogger() { return Object.freeze({ log() {}, info() {}, warn() {}, error() {}, debug() {} }); }
export default createFakeHelperRuntime;
