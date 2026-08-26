'use strict';

import ConfigStudioManager from './ConfigStudioManager.js';
import { createConfigStudioCommands } from './console/ConfigStudioCommands.js';
import ConfigRedisRolloutTransport from './operations/ConfigRedisRolloutTransport.js';
import { bindSingleton, bindValue, hasService, resolveService, tagBinding } from './support/index.js';

export * from './support/index.js';
export * from './contracts/index.js';
export * from './registry/index.js';
export * from './analysis/index.js';
export * from './validation/index.js';
export * from './compiler/index.js';
export * from './manifest/index.js';
export * from './operations/index.js';
export * from './generation/index.js';
export * from './preview/index.js';
export * from './console/index.js';
export { ConfigStudioManager };

function settingsFrom(config, explicit = null) {
  if (explicit && typeof explicit === 'object') return explicit;
  for (const key of ['config-studio','configStudio']) {
    try {
      const value = config?.get?.(key);
      if (value && typeof value === 'object' && !Array.isArray(value)) return value;
    } catch {}
  }
  return {};
}

function commandKey(name) {
  return `command.config-studio.${String(name).replace(/:+/g,'.').replace(/[^A-Za-z0-9_.-]+/g,'.')}`;
}

export function installConfigStudio(app, options = {}) {
  if (!app) throw new TypeError('installConfigStudio() requires an application.');
  const existing = resolveService(app,'config.studio');
  if (existing) return existing;

  const config = options.config || resolveService(app,'config');
  const manager = new ConfigStudioManager({
    app,
    config,
    settings: settingsFrom(config, options.studioSettings || null),
  });

  bindValue(app,'config.studio',manager);
  bindValue(app,'config.studio.manager',manager);
  bindValue(app,'config.studio.registry',manager.registry);
  bindValue(app,'config.studio.values',manager.values);
  bindValue(app,'config.studio.manifest',manager.manifest);
  bindValue(app,'config.studio.generator',manager.generator);
  bindValue(app,'config.studio.patch.compiler',manager.patchCompiler);
  bindValue(app,'config.studio.redis.transport.class',ConfigRedisRolloutTransport);

  const commands = createConfigStudioCommands(manager);
  for (const command of commands) {
    const key = commandKey(command.name);
    if (hasService(app,key)) continue;
    bindSingleton(app,key,()=>command);
    tagBinding(app,key,'console.command','config.studio.command');
  }

  try {
    app.consoleNamespace?.('config',{
      label:'Config Studio',
      description:'Configuration contracts, manifests, safe mutation, patches and rollout.',
      order:85,
    });
  } catch {}

  if (typeof app.configStudio !== 'function') Object.defineProperty(app,'configStudio',{configurable:true,enumerable:false,value:()=>resolveService(app,'config.studio')});
  if (typeof app.configManifest !== 'function') Object.defineProperty(app,'configManifest',{configurable:true,enumerable:false,value:()=>resolveService(app,'config.studio.manifest')});
  if (typeof app.configModule !== 'function') Object.defineProperty(app,'configModule',{configurable:true,enumerable:false,value:(id)=>resolveService(app,'config.studio')?.module(id)});

  if (options.provider) options.provider.configStudio = manager;
  return manager;
}

export function createConfigStudio(options = {}) {
  return new ConfigStudioManager(options);
}

export default { installConfigStudio, createConfigStudio, ConfigStudioManager };
