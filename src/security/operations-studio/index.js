'use strict';

import SecurityOperationsStudio from './SecurityOperationsStudio.js';
import { createSecurityStudioCommands } from './commands.js';
import {
  bindService,
  resolveService,
  tagService,
} from './support.js';

export * from './support.js';
export * from './contracts.js';
export * from './registry.js';
export * from './operations.js';
export * from './adapters.js';
export * from './manifest.js';
export * from './generation.js';
export * from './playbooks.js';
export * from './reporting.js';
export * from './server.js';
export * from './commands.js';
export { SecurityOperationsStudio };

function bindingName(name) {
  return `command.security-operations-studio.${String(name).replace(/:+/g, '.').replace(/[^A-Za-z0-9_.-]+/g, '.')}`;
}

function existingCommand(app, name) {
  const registry = resolveService(app, 'console.registry') || resolveService(app, 'command.registry');
  try { if (registry?.has?.(name)) return true; } catch {}
  try { if (registry?.find?.(name)) return true; } catch {}
  return false;
}

function configSettings(app) {
  const config = resolveService(app, 'config');
  for (const key of ['security-operations-studio', 'security.operationsStudio', 'security.operations-studio']) {
    try {
      const value = config?.get?.(key);
      if (value && typeof value === 'object') return value;
    } catch {}
  }
  return {};
}

export function installSecurityOperationsStudio(app, options = {}) {
  if (!app) throw new TypeError('installSecurityOperationsStudio() requires an application.');
  const existing = resolveService(app, 'security.operations.studio');
  if (existing) return existing;

  const studio = new SecurityOperationsStudio({
    app,
    securityResolver: options.securityResolver || (() => resolveService(app, 'security') || resolveService(app, 'security.manager')),
    settings: { ...configSettings(app), ...(options.settings || {}) },
  });

  const bindings = {
    'security.operations.studio': studio,
    'security.operations.studio.manager': studio,
    'security.operations.studio.registry': studio.registry,
    'security.operations.studio.operations': studio.operations,
    'security.operations.studio.playbooks': studio.playbooks,
    'security.operations.studio.baselines': studio.baselines,
    'security.operations.studio.exceptions': studio.exceptions,
    'security.operations.studio.manifest': studio.manifest,
    'security.operations.studio.guard': studio.guard,
    'security.operations.studio.runner': studio.runner,
    'security.operations.studio.approvals': studio.approvals,
    'security.operations.studio.journal': studio.journal,
    'security.operations.studio.generator': studio.generator,
  };
  for (const [name, value] of Object.entries(bindings)) bindService(app, name, value);

  for (const command of createSecurityStudioCommands(studio)) {
    if (existingCommand(app, command.name)) continue;
    const binding = bindingName(command.name);
    bindService(app, binding, command);
    if (!tagService(app, binding, 'console.command', 'security.command')) {
      throw new Error(`Could not tag Security Operations Studio command [${command.name}].`);
    }
  }

  if (typeof app.securityOperationsStudio !== 'function') {
    Object.defineProperty(app, 'securityOperationsStudio', {
      configurable: true,
      enumerable: false,
      value: () => resolveService(app, 'security.operations.studio'),
    });
  }
  if (typeof app.securityManifest !== 'function') {
    Object.defineProperty(app, 'securityManifest', {
      configurable: true,
      enumerable: false,
      value: () => resolveService(app, 'security.operations.studio.manifest'),
    });
  }
  try {
    app.consoleNamespace?.('security', {
      label: 'Security Operations Studio',
      description: 'Security policy, posture, operations, playbooks, evidence, and release gates.',
      order: 90,
    });
  } catch {}
  if (options.provider) options.provider.securityOperationsStudio = studio;
  return studio;
}

export function createSecurityOperationsStudio(options = {}) {
  return new SecurityOperationsStudio(options);
}

export default {
  installSecurityOperationsStudio,
  createSecurityOperationsStudio,
  SecurityOperationsStudio,
};
