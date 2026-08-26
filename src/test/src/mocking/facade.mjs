'use strict';

import { currentExecutionContext } from '../runtime/ExecutionContext.mjs';
import { createMockFunction } from './MockSandbox.mjs';

function sandbox() {
  const active = currentExecutionContext()?.mock;
  if (!active) {
    const error = new Error('This mock operation requires a running RawNode Test. Use createMockFunction() for standalone mocks.');
    error.code = 'RNT_MOCK_CONTEXT_REQUIRED';
    throw error;
  }
  return active;
}

export const mock = Object.freeze({
  fn(implementation) { return sandbox().fn(implementation); },
  spyOn(object, property, accessType) { return sandbox().spyOn(object, property, accessType); },
  stub(object, property, value) { return sandbox().stub(object, property, value); },
  module(specifier, factory) { return sandbox().module(specifier, factory); },
  unmock(specifier) { return sandbox().unmock(specifier); },
  requireActual(specifier) { return sandbox().requireActual(specifier); },
  importActual(specifier, parent) { return sandbox().importActual(specifier, parent); },
  import(specifier, parent) { return sandbox().import(specifier, parent); },
  useFakeTimers(options) { return sandbox().useFakeTimers(options); },
  useRealTimers() { return sandbox().useRealTimers(); },
  setSystemTime(value) { return sandbox().setSystemTime(value); },
  guardNetwork(options) { return sandbox().guardNetwork(options); },
  clearAllMocks() { return sandbox().clearAllMocks(); },
  resetAllMocks() { return sandbox().resetAllMocks(); },
  restoreAllMocks() { return sandbox().restoreAllMocks(); },
});

export const createMock = createMockFunction;
export const mockModule = (specifier, factory) => mock.module(specifier, factory);
export const stubTimers = (options) => mock.useFakeTimers(options);
