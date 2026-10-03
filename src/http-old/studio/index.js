'use strict';

import HttpStudioManager from './HttpStudioManager.js';
import { bindService, bindingExists, tagService } from './support/index.js';
import { createHttpStudioCommands } from './console/HttpStudioCommands.js';

const OWNER = Symbol.for('rawnode.http.studio.manager');

function bind(app, name, value, options = {}) {
  if (bindingExists(app, name)) {
    if (options.replace !== true) return false;
  }
  return bindService(app, name, value);
}

function addHelper(app, name, factory) {
  if (!app || typeof app[name] === 'function') return false;
  Object.defineProperty(app, name, {
    configurable: true,
    enumerable: false,
    writable: false,
    value: factory,
  });
  return true;
}

function publishProviderCommands(provider, commands) {
  if (!provider) return;
  const existing = Array.isArray(provider.commands) ? provider.commands : [];
  const byName = new Map(existing.map((command) => [command.name || command.signature?.split?.(/\s+/u)?.[0], command]));
  for (const command of commands) byName.set(command.name, command);
  provider.commands = [...byName.values()];
  provider.getCommands = () => provider.commands;
}

export function installHttpStudio(app, options = {}) {
  if (app?.[OWNER]) return app[OWNER];
  const manager = options.manager || new HttpStudioManager({ app, ...options });
  const commands = createHttpStudioCommands(manager);

  bind(app, 'http.studio', manager);
  bind(app, 'http.studio.manager', manager);
  bind(app, 'http.studio.registry', manager.registry);
  bind(app, 'http.studio.contracts', manager.contractCompiler);
  bind(app, 'http.studio.manifest', manager.manifest);
  bind(app, 'http.studio.clientManifest', manager.clientManifestCompiler);
  bind(app, 'http.studio.openapi', manager.openApiCompiler);
  bind(app, 'http.studio.simulation', manager.simulation);
  bind(app, 'http.studio.releaseGate', manager.releaseGate);
  bind(app, 'http.studio.capacity', manager.capacityPlanner);
  bind(app, 'http.studio.protocolEvolution', manager.protocolPlanner);

  for (const command of commands) {
    const binding = `command.http-studio.${command.name.replaceAll(':', '.')}`;
    bind(app, binding, command);
    tagService(app, binding, 'console.command', 'http.studio.command');
  }
  publishProviderCommands(options.provider, commands);

  addHelper(app, 'httpStudio', () => manager);
  addHelper(app, 'httpContracts', () => manager.contractCompiler);
  addHelper(app, 'httpManifest', () => manager.manifest);
  addHelper(app, 'httpClientManifest', () => manager.clientManifestCompiler);
  addHelper(app, 'httpOpenApi', () => manager.openApiCompiler);
  addHelper(app, 'httpSimulation', () => manager.simulation);
  addHelper(app, 'httpReleaseGate', () => manager.releaseGate);
  addHelper(app, 'httpCapacityPlan', (options = {}) => manager.capacity(options));

  Object.defineProperty(manager, 'commands', {
    configurable: false,
    enumerable: true,
    writable: false,
    value: Object.freeze(commands),
  });
  Object.defineProperty(manager, 'listenerOwned', { value: false, enumerable: true });
  Object.defineProperty(manager, 'transportOwned', { value: false, enumerable: true });

  if (app) Object.defineProperty(app, OWNER, { configurable: true, value: manager });
  return manager;
}

export * from './support/index.js';
export * from './compatibility/index.js';
export * from './contracts/index.js';
export * from './registry/index.js';
export * from './discovery/index.js';
export * from './compiler/index.js';
export * from './analysis/index.js';
export * from './validation/index.js';
export * from './manifest/index.js';
export * from './generation/index.js';
export * from './simulation/index.js';
export * from './testing/index.js';
export * from './operations/index.js';
export * from './runtime/index.js';
export * from './client/index.js';
export * from './integrations/index.js';
export * from './console/index.js';
export { HttpStudioManager } from './HttpStudioManager.js';
export default installHttpStudio;
