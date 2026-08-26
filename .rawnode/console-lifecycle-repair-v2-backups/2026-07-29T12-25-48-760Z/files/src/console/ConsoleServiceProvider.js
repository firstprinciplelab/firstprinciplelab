'use strict';

// src/console/ConsoleServiceProvider.js

import { CommandRegistry } from './CommandRegistry.js';
import { CommandListCommand } from './commands/CommandListCommand.js';
import { DoctorCommand } from './commands/DoctorCommand.js';
import { EnvCommand } from './commands/EnvCommand.js';
import { EnvDoctorCommand } from './commands/EnvDoctorCommand.js';
import { EnvAuditCommand } from './commands/EnvAuditCommand.js';
import { EnvCleanCommand } from './commands/EnvCleanCommand.js';
import { EnvInstallCommand } from './commands/EnvInstallCommand.js';
import { EnvExampleCommand } from './commands/EnvExampleCommand.js';
import { EnvGetCommand } from './commands/EnvGetCommand.js';
import { EnvSetCommand } from './commands/EnvSetCommand.js';
import { EnvUnsetCommand } from './commands/EnvUnsetCommand.js';
import { EnvReloadCommand } from './commands/EnvReloadCommand.js';
import { EnvFileManager } from './env/EnvFileManager.js';
import { LiveDoctorCommand } from './commands/LiveDoctorCommand.js';
import { LiveManifestCommand } from './commands/LiveManifestCommand.js';
import { LiveHealthCommand } from './commands/LiveHealthCommand.js';
import { LiveMetricsCommand } from './commands/LiveMetricsCommand.js';
import { LiveRoomsCommand } from './commands/LiveRoomsCommand.js';
import { LiveStateCommand } from './commands/LiveStateCommand.js';
import { LiveFlushCommand } from './commands/LiveFlushCommand.js';
import { LiveInspectCommand } from './commands/LiveInspectCommand.js';
import { LiveActionCommand } from './commands/LiveActionCommand.js';
import { LivePublishAssetsCommand } from './commands/LivePublishAssetsCommand.js';
import { LiveInstallCommand } from './commands/LiveInstallCommand.js';
import { LiveTestCommand } from './commands/LiveTestCommand.js';
import { LiveBenchCommand } from './commands/LiveBenchCommand.js';
import { CacheClearCommand } from './commands/CacheClearCommand.js';
import { ViewClearCommand } from './commands/ViewClearCommand.js';
import { ViewWarmCommand } from './commands/ViewWarmCommand.js';

function bindSingleton(app, key, factory) {
  if (typeof app?.singleton === 'function') return app.singleton(key, factory);
  if (typeof app?.bind === 'function') return app.bind(key, factory, { singleton: true });
  return undefined;
}

function tryTag(app, tag, value) {
  try {
    if (typeof app?.tag === 'function') return app.tag(value, tag);
    if (typeof app?.container?.tag === 'function') return app.container.tag(value, tag);
    if (typeof app?.tagged === 'function' && typeof app?.bind === 'function') return undefined;
  } catch {}
  return undefined;
}

function safeResolve(app, key, fallback = null) {
  try {
    if (app && typeof app.resolve === 'function') {
      const value = app.resolve(key);
      return value === undefined ? fallback : value;
    }
  } catch {}
  return fallback;
}

export class ConsoleServiceProvider {
  static dependencies = ['app'];
  static priority = 3;

  constructor(app) {
    this.app = app;
  }

  register() {
    const app = this.app;

    bindSingleton(app, 'console.registry', () => {
      const registry = new CommandRegistry(app, { strict: false });
      registry.addMany([
        CommandListCommand,
        DoctorCommand,
        EnvCommand,
        EnvDoctorCommand,
        EnvAuditCommand,
        EnvCleanCommand,
        EnvInstallCommand,
        EnvExampleCommand,
        EnvGetCommand,
        EnvSetCommand,
        EnvUnsetCommand,
        EnvReloadCommand,
        LiveDoctorCommand,
        LiveManifestCommand,
        LiveHealthCommand,
        LiveMetricsCommand,
        LiveRoomsCommand,
        LiveStateCommand,
        LiveFlushCommand,
        LiveInspectCommand,
        LiveActionCommand,
        LivePublishAssetsCommand,
        LiveInstallCommand,
        LiveTestCommand,
        LiveBenchCommand,
        CacheClearCommand,
        ViewClearCommand,
        ViewWarmCommand,
      ]);
      return registry;
    });

    bindSingleton(app, 'command.registry', () => app.resolve('console.registry'));

    bindSingleton(app, 'console.env', () => new EnvFileManager(app));
    bindSingleton(app, 'env.console', () => app.resolve('console.env'));
    bindSingleton(app, 'console.commands.env', () => [
      EnvCommand,
      EnvDoctorCommand,
      EnvAuditCommand,
      EnvCleanCommand,
      EnvInstallCommand,
      EnvExampleCommand,
      EnvGetCommand,
      EnvSetCommand,
      EnvUnsetCommand,
      EnvReloadCommand,
    ]);

    bindSingleton(app, 'console.commands.live', () => [
      LiveDoctorCommand,
      LiveManifestCommand,
      LiveHealthCommand,
      LiveMetricsCommand,
      LiveRoomsCommand,
      LiveStateCommand,
      LiveFlushCommand,
      LiveInspectCommand,
      LiveActionCommand,
      LivePublishAssetsCommand,
      LiveInstallCommand,
      LiveTestCommand,
      LiveBenchCommand,
    ]);

    if (typeof app.command !== 'function') {
      app.command = (CommandClass) => {
        const registry = app.resolve('console.registry');
        registry.add(CommandClass);
        return app;
      };
    }

    if (typeof app.commands !== 'function') {
      app.commands = (...commands) => {
        const registry = app.resolve('console.registry');
        registry.addMany(commands.flat());
        return app;
      };
    }

    tryTag(app, 'console.command', CommandListCommand);
    tryTag(app, 'console.command', DoctorCommand);
    tryTag(app, 'console.command', LiveDoctorCommand);
  }

  async boot() {
    const registry = this.app.resolve('console.registry');
    await registry.syncFromContainer?.(this.app);

    // Provider-owned Live Pages commands are bound by LiveServiceProvider, not by
    // the console module itself. Add them explicitly as a safety net so
    // `node raw live:pages:install --force` works even when container tags are
    // not exposed through the Application facade.
    for (const key of ['command.live.pages.doctor', 'command.live.pages.install']) {
      const command = safeResolve(this.app, key, null);
      if (command) registry.add(command);
    }
  }
}

export default ConsoleServiceProvider;
