'use strict';

import UdpStudioManager from './UdpStudioManager.js';
import { createUdpStudioCommands } from './console/UdpStudioCommands.js';
import {
  bindService,
  bindingExists,
  resolveService,
  tagService,
} from './support/index.js';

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
export { UdpStudioManager };

function commandBinding(name) {
  return `command.udp-studio.${String(name)
    .replace(/:+/g, '.')
    .replace(/[^A-Za-z0-9_.-]+/g, '.')}`;
}

function configOf(app, options) {
  if (options.settings && typeof options.settings === 'object') {
    return options.settings;
  }

  const config = resolveService(app, 'config', null, { passive: true });
  try {
    return config?.get?.('udp-studio')
      || config?.get?.('udpStudio')
      || {};
  } catch {
    return {};
  }
}

function mergeProviderCommands(provider, commands) {
  if (!provider) return;

  const previousCommands = Array.isArray(provider.commands)
    ? provider.commands
    : [];
  const previousGetCommands = typeof provider.getCommands === 'function'
    ? provider.getCommands.bind(provider)
    : null;

  const merge = (values = []) => {
    const map = new Map();
    for (const entry of [...values, ...commands]) {
      const key = entry?.name || entry?.signature;
      if (key) map.set(key, entry);
    }
    return [...map.values()];
  };

  provider.commands = merge(previousCommands);
  provider.getCommands = () => merge(
    previousGetCommands
      ? previousGetCommands()
      : previousCommands,
  );
}

export function installUdpStudio(app, options = {}) {
  if (!app) {
    throw new TypeError('installUdpStudio() requires an application.');
  }

  const existing = resolveService(app, 'udp.studio', null, {
    passive: true,
  });
  if (existing) return existing;

  /*
   * Do not resolve udp.manager here. That binding may construct a dgram socket.
   * The active UdpServiceProvider passes its already-created orchestration
   * manager into this installer.
   */
  const manager = new UdpStudioManager({
    app,
    provider: options.provider || null,
    manager:
      options.manager
      || options.runtime
      || options.provider?._manager
      || null,
    runtimeSettings:
      options.runtimeSettings
      || options.providerSettings
      || options.provider?._settings
      || options.settings?.provider
      || resolveService(app, 'udp.settings', {}, { passive: true }),
    routeManager: options.routeManager || null,
    settings: configOf(app, options),
  });

  const services = {
    'udp.studio': manager,
    'udp.studio.manager': manager,
    'udp.studio.registry': manager.registry,
    'udp.studio.contracts': manager.contractCompiler,
    'udp.studio.server-graph': manager.serverGraphCompiler,
    'udp.studio.client-graph': manager.clientGraphCompiler,
    'udp.studio.client-manifest': manager.clientManifestCompiler,
    'udp.studio.manifest': manager.manifest,
    'udp.studio.generator': manager.generator,
    'udp.studio.simulation': manager.simulation,
    'udp.studio.peer-groups': manager.peerGroups,
    'udp.studio.presence': manager.presence,
    'udp.studio.presets': manager.presets,
    'udp.studio.http': manager.httpBridge,
    'udp.studio.release-gate': manager.releaseGate,
    'udp.studio.transport-advisor': manager.transportAdvisor,
  };

  for (const [name, value] of Object.entries(services)) {
    bindService(app, name, value);
  }

  const commands = createUdpStudioCommands(manager);
  for (const item of commands) {
    const binding = commandBinding(item.name);
    if (!bindingExists(app, binding)) {
      bindService(app, binding, item);
    }
    tagService(
      app,
      binding,
      'console.command',
      'command',
      'udp.command',
      'udp',
      'udp.studio',
    );
  }

  if (options.provider) {
    options.provider.udpStudio = manager;
    mergeProviderCommands(options.provider, commands);
  }

  try {
    app.consoleNamespace?.('udp', {
      label: 'UDP Studio',
      description:
        'UDP applications, datagrams, commands, queries, clients, '
        + 'reliability, security, simulations, parity, and release assurance.',
      order: 34,
    });
  } catch {}

  const helpers = {
    udpStudio: () => resolveService(app, 'udp.studio'),
    udpContracts: () => resolveService(app, 'udp.studio.contracts'),
    udpManifest: () => resolveService(app, 'udp.studio.manifest'),
    udpClientManifest: () => resolveService(app, 'udp.studio.client-manifest'),
    udpSimulation: () => resolveService(app, 'udp.studio.simulation'),
    udpReleaseGate: () => resolveService(app, 'udp.studio.release-gate'),
    udpTransportAdvisor: () => resolveService(app, 'udp.studio.transport-advisor'),
    udpPeerGroups: () => resolveService(app, 'udp.studio.peer-groups'),
    udpPresenceStudio: () => resolveService(app, 'udp.studio.presence'),
  };

  for (const [name, resolver] of Object.entries(helpers)) {
    if (typeof app[name] !== 'function') {
      Object.defineProperty(app, name, {
        configurable: true,
        enumerable: false,
        writable: false,
        value: resolver,
      });
    }
  }

  return manager;
}

export function createUdpStudio(options = {}) {
  return new UdpStudioManager(options);
}

export default {
  installUdpStudio,
  createUdpStudio,
  createUdpStudioCommands,
  UdpStudioManager,
};
