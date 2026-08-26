'use strict';
import TcpStudioManager from './TcpStudioManager.js';
import { createTcpStudioCommands } from './console/TcpStudioCommands.js';
import { bindService, bindingExists, resolveService, tagService } from './support/index.js';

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
export * from './console/index.js';
export { TcpStudioManager };

function commandBinding(name) {
  return `command.tcp-studio.${String(name).replace(/:+/g,'.').replace(/[^A-Za-z0-9_.-]+/g,'.')}`;
}

function configOf(app, options) {
  if (options.settings && typeof options.settings === 'object') return options.settings;
  const config = resolveService(app, 'config', null, { passive: true });
  try { return config?.get?.('tcp-studio') || config?.get?.('tcpStudio') || {}; }
  catch { return {}; }
}

export function installTcpStudio(app, options = {}) {
  if (!app) throw new TypeError('installTcpStudio() requires an application.');
  const existing = resolveService(app, 'tcp.studio', null, { passive: true });
  if (existing) return existing;

  const manager = new TcpStudioManager({
    app,
    manager: options.manager || options.runtime || resolveService(app, 'tcp.manager', null, { passive: true }),
    providerSettings: options.providerSettings || options.settings?.provider || resolveService(app, 'tcp.settings', {}, { passive: true }),
    settings: configOf(app, options),
  });

  const services = {
    'tcp.studio': manager,
    'tcp.studio.manager': manager,
    'tcp.studio.registry': manager.registry,
    'tcp.studio.contracts': manager.contractCompiler,
    'tcp.studio.client-manifest': manager.clientCompiler,
    'tcp.studio.manifest': manager.manifest,
    'tcp.studio.generator': manager.generator,
    'tcp.studio.simulation': manager.simulation,
    'tcp.studio.presets': manager.presets,
    'tcp.studio.http': manager.httpBridge,
    'tcp.studio.release-gate': manager.releaseGate,
  };
  for (const [name, value] of Object.entries(services)) bindService(app, name, value);

  const commands = createTcpStudioCommands(manager);
  for (const item of commands) {
    const binding = commandBinding(item.name);
    if (!bindingExists(app, binding)) bindService(app, binding, item);
    tagService(app, binding, 'console.command', 'command', 'tcp.command', 'tcp', 'tcp.studio');
  }

  if (options.provider) {
    options.provider.tcpStudio = manager;
    const existingCommands = Array.isArray(options.provider.commands) ? options.provider.commands : [];
    options.provider.commands = [...existingCommands, ...commands];
    const previous = typeof options.provider.getCommands === 'function' ? options.provider.getCommands.bind(options.provider) : null;
    options.provider.getCommands = () => {
      const base = previous ? previous() : existingCommands;
      const values = Array.isArray(base) ? base : [];
      const map = new Map([...values, ...commands].map((entry) => [entry.name || entry.signature, entry]));
      return [...map.values()];
    };
  }

  try { app.consoleNamespace?.('tcp', { label: 'TCP Studio', description: 'TCP applications, RPC, events, service clients, contracts, simulations, parity, and release assurance.', order: 33 }); }
  catch {}

  const helpers = {
    tcpStudio: () => resolveService(app, 'tcp.studio'),
    tcpContracts: () => resolveService(app, 'tcp.studio.contracts'),
    tcpManifest: () => resolveService(app, 'tcp.studio.manifest'),
    tcpClientManifest: () => resolveService(app, 'tcp.studio.client-manifest'),
    tcpSimulation: () => resolveService(app, 'tcp.studio.simulation'),
    tcpReleaseGate: () => resolveService(app, 'tcp.studio.release-gate'),
  };
  for (const [name, resolver] of Object.entries(helpers)) {
    if (typeof app[name] !== 'function') Object.defineProperty(app, name, { configurable: true, enumerable: false, value: resolver });
  }

  return manager;
}

export function createTcpStudio(options = {}) { return new TcpStudioManager(options); }
export default { installTcpStudio, createTcpStudio, TcpStudioManager };
