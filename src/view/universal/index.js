'use strict';

export * from './constants.js';
export * from './errors/UniversalViewError.js';
export * from './support/safe.js';
export * from './state/PublicStateSerializer.js';
export * from './compiler/UniversalSourceAnalyzer.js';
export * from './UniversalViewDescriptor.js';
export * from './UniversalViewManager.js';
export * from './manifest/UniversalViewManifest.js';
export * from './console/UniversalViewCommands.js';

export async function precompileUniversalViews(options = {}) {
  const compiler = await import(
    './manifest/precompileUniversalViews.js'
  );
  return await compiler.precompileUniversalViews(options);
}
