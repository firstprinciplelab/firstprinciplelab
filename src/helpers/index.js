'use strict';

export * from './errors/index.js';
export * from './compatibility/index.js';
export * from './support/safe.js';
export * from './core/index.js';
export * from './context/index.js';
export * from './primitives/index.js';
export * from './fluent/index.js';
export * from './framework/index.js';
// Resolve the intentional name overlap: contextual deadline() is canonical at the root.
export { deadline } from './framework/accessors.js';
export { deadline as createDeadline } from './primitives/time.js';
export * from './bridges/index.js';
export * from './discovery/index.js';
export * from './observability/index.js';
export * from './console/index.js';

import * as primitives from './primitives/index.js';
import * as fluent from './fluent/index.js';
import * as framework from './framework/accessors.js';
import {
  HelperRuntime,
  createHelperRuntime,
  HelperRegistry,
  HelperDefinition,
  defineHelper,
  HelperContributor,
  defineHelperContributor,
} from './core/index.js';
import { registerFrameworkHelpers } from './framework/registerFrameworkHelpers.js';

export const RawNodeHelpers = Object.freeze({
  ...primitives,
  ...fluent,
  ...framework,
  HelperRuntime,
  createHelperRuntime,
  HelperRegistry,
  HelperDefinition,
  defineHelper,
  HelperContributor,
  defineHelperContributor,
  registerFrameworkHelpers,
});

export default RawNodeHelpers;
