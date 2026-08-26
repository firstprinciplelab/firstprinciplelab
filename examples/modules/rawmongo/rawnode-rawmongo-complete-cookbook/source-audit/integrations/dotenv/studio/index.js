'use strict';

import { EnvironmentStudioManager } from './EnvironmentStudioManager.js';
import { createEnvironmentStudioCommands, ENVIRONMENT_STUDIO_COMMANDS } from './console/EnvironmentStudioCommands.js';
import { bindService, bool, registerNamespace, tagService } from './support/index.js';

export { EnvironmentStudioManager } from './EnvironmentStudioManager.js';
export { EnvironmentDefinitionRegistry } from './registry/EnvironmentDefinitionRegistry.js';
export { EnvironmentSourceAnalyzer, DEFAULT_SOURCE_PLAN } from './analysis/EnvironmentSourceAnalyzer.js';
export { EnvironmentManifestManager } from './manifest/EnvironmentManifestManager.js';
export { EnvironmentGenerator } from './generation/EnvironmentGenerator.js';
export { EnvironmentStudioServer } from './preview/EnvironmentStudioServer.js';
export * from './contracts/index.js';
export * from './errors/EnvironmentStudioError.js';
export { ENVIRONMENT_STUDIO_COMMANDS, createEnvironmentStudioCommands } from './console/EnvironmentStudioCommands.js';
export * from './support/index.js';

const INSTALL_KEY = Symbol.for('rawnode.environment-studio.installation');

export function installEnvironmentStudio(app, options = {}) {
  if (!app) return null;
  if (app[INSTALL_KEY]) return app[INSTALL_KEY];
  if (!bool(process.env.ENVIRONMENT_STUDIO_ENABLED, true)) return null;

  const manager = options.studio || new EnvironmentStudioManager({
    app,
    dotenv: options.manager || options.dotenv || null,
    loader: options.loader || null,
    settings: options.configuration || options.settings || {},
  });

  const bindings = Object.freeze({
    'environment.studio': manager,
    'environment.studio.manager': manager,
    'environment.studio.registry': manager.registry,
    'environment.studio.manifest': manager.manifest,
    'environment.studio.generator': manager.generator,
    'environment.studio.sources': manager.sources,
  });

  for (const [name, value] of Object.entries(bindings)) bindService(app, name, value);

  const commands = createEnvironmentStudioCommands(app);
  const commandBindings = [];
  for (const instance of commands) {
    const binding = `command.environment-studio.${instance.name.replaceAll(':', '.')}`;
    if (bindService(app, binding, instance)) {
      tagService(app, binding, 'console.command');
      commandBindings.push(binding);
    }
  }
  bindService(app, 'environment.studio.commands', Object.freeze(commandBindings));
  bindService(app, 'environment.studio.command-descriptors', ENVIRONMENT_STUDIO_COMMANDS);

  registerNamespace(app, 'env', {
    label: 'Environment',
    description: 'Dotenv, environment ownership, manifests, secrets, runtime policy and rollout.',
    providers: ['DotenvServiceProvider', 'ConfigServiceProvider'],
  });

  if (typeof app.environmentStudio !== 'function') app.environmentStudio = () => manager;
  if (typeof app.environmentManifest !== 'function') app.environmentManifest = () => manager.manifest;
  if (typeof app.environmentModule !== 'function') app.environmentModule = (identity) => manager.registry.get(identity);
  if (typeof app.environmentVariable !== 'function') app.environmentVariable = (key) => manager.registry.variables().find((item) => item.key === String(key).toUpperCase()) || null;
  if (typeof app.environmentSourcePlan !== 'function') app.environmentSourcePlan = () => manager.sourcePlan();
  if (typeof app.environmentRestartPlan !== 'function') app.environmentRestartPlan = () => manager.restartPlan();

  const installation = Object.freeze({ manager, bindings, commandBindings: Object.freeze(commandBindings), commands: ENVIRONMENT_STUDIO_COMMANDS });
  try { Object.defineProperty(app, INSTALL_KEY, { value: installation, enumerable: false, configurable: false }); }
  catch { app[INSTALL_KEY] = installation; }
  return installation;
}

export default installEnvironmentStudio;
