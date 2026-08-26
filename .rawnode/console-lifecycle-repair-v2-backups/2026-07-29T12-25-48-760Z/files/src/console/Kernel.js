'use strict';

// src/console/Kernel.js

import { EventEmitter } from 'node:events';
import path from 'node:path';


/* -------------------------------------------------------------------------- */
/* Storage/FS/RMFS                                                         */
/* -------------------------------------------------------------------------- */

import {StorageDoctorCommand} from './commands/StorageDoctorCommand.js';
import {StorageLinkCommand}from './commands/StorageLinkCommand.js';
import {StorageLinksCommand} from './commands/StorageLinksCommand.js';
import {StorageUnlinkCommand} from './commands/StorageUnlinkCommand.js';

import { CommandRegistry } from './CommandRegistry.js';
import { ServeCommand } from './commands/ServeCommand.js';
import { LiveListCommand } from './commands/LiveListCommand.js';
import { MakeControllerCommand } from './commands/MakeControllerCommand.js';
import { MakeViewCommand } from './commands/MakeViewCommand.js';
import { MakeLayoutCommand } from './commands/MakeLayoutCommand.js';
import { MakeComponentCommand } from './commands/MakeComponentCommand.js';
import { AssetsPublishCommand } from './commands/AssetsPublishCommand.js';
import { AssetsWatchCommand } from './commands/AssetsWatchCommand.js';
import { MakeEventCommand } from './commands/MakeEventCommand.js';
import { MakeListenerCommand } from './commands/MakeListenerCommand.js';
import { MakeSubscriberCommand } from './commands/MakeSubscriberCommand.js';
import { ClearCacheCommand } from './commands/ClearCacheCommand.js';
import { EventsListCommand } from './commands/EventsListCommand.js';
import { EventsTailCommand } from './commands/EventsTailCommand.js';
import { MakeJobCommand } from './commands/MakeJobCommand.js';
import { DbSeedCommand } from './commands/DbSeedCommand.js';
import { MakeCommandCommand } from './commands/MakeCommandCommand.js';
import { MakeEventListenerCommand } from './commands/MakeEventListenerCommand.js';
import { MakeFactoryCommand } from './commands/MakeFactoryCommand.js';
import { MakeGuardCommand } from './commands/MakeGuardCommand.js';
import { MakeMiddlewareCommand } from './commands/MakeMiddlewareCommand.js';
import { MakeModelCommand } from './commands/MakeModelCommand.js';
import { MakeObserverCommand } from './commands/MakeObserverCommand.js';
import { MakeObserverEventCommand } from './commands/MakeObserverEventCommand.js';
import { MakePolicyCommand } from './commands/MakePolicyCommand.js';
import { MakeProviderCommand } from './commands/MakeProviderCommand.js';
import { MakeRepositoryCommand } from './commands/MakeRepositoryCommand.js';
import { MakeResourceCommand } from './commands/MakeResourceCommand.js';
import { MakeSeedCommand } from './commands/MakeSeedCommand.js';
import { MakeServiceCommand } from './commands/MakeServiceCommand.js';
import { MakeValidatorCommand } from './commands/MakeValidatorCommand.js';
import { MakeLiveCommand } from './commands/MakeLiveCommand.js';

// Next-level console/Live operations.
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

function safeResolve(app, key, fallback = null) {
  try { return app?.resolve?.(key) ?? fallback; } catch { return fallback; }
}

const CORE_COMMANDS = [
  ServeCommand,
  LiveListCommand,
  MakeControllerCommand,
  MakeViewCommand,
  MakeLayoutCommand,
  MakeComponentCommand,
  AssetsPublishCommand,
  AssetsWatchCommand,
  MakeEventCommand,
  MakeListenerCommand,
  MakeSubscriberCommand,
  MakeJobCommand,
  EventsTailCommand,
  EventsListCommand,
  ClearCacheCommand,
  MakeGuardCommand,
  MakeFactoryCommand,
  MakeEventListenerCommand,
  MakeCommandCommand,
  DbSeedCommand,
  MakeMiddlewareCommand,
  MakeModelCommand,
  MakeObserverCommand,
  MakeObserverEventCommand,
  MakePolicyCommand,
  MakeProviderCommand,
  MakeRepositoryCommand,
  MakeResourceCommand,
  MakeSeedCommand,
  MakeServiceCommand,
  MakeValidatorCommand,
  MakeLiveCommand,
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
  StorageDoctorCommand,
  StorageLinkCommand,
  StorageLinksCommand,
  StorageUnlinkCommand
  
];

export class Kernel extends EventEmitter {
  constructor(app) {
    super();
    this.app = app;
    this.commands = [...CORE_COMMANDS]; // Back-compat for code reading kernel.commands directly.
    this.registry = safeResolve(app, 'console.registry') || safeResolve(app, 'command.registry') || new CommandRegistry(app, { strict: false });
    this.registry.setApplication(app).addMany(this.commands);
    this._autoLoaded = false;
  }

  register(commandClass, options = {}) {
    this.commands.push(commandClass);
    this.registry.add(commandClass, options);
    return this;
  }

  async loadCommandsFrom(directory) {
    await this.registry.discover(directory, { recursive: true });
    return this;
  }

  async handle(argv) {
    this._installSignalHandlers();
    await this._autoLoad();
    await this.registry.syncFromContainer?.(this.app);

    const inputArgs = argv.slice(2);
    const commandName = inputArgs[0];
    const quiet = inputArgs.includes('--quiet');
    const verbose = inputArgs.includes('--verbose');
    const jsonMode = inputArgs.includes('--json');

    if (!commandName || commandName === 'list' || commandName === 'help' || commandName === '--help' || commandName === '-h') {
      this.printHelp();
      return;
    }

    const command = this.registry.parse(commandName, inputArgs, this.app);
    if (!command) {
      console.error(`\x1b[31mCommand "${commandName}" not found.\x1b[0m`);
      process.exitCode = 1;
      return;
    }

    command.setVerbosity?.({ quiet: quiet || jsonMode, verbose });
    command._jsonMode = jsonMode;
    command._startTimer?.();

    try {
      const result = await command.handle();
      if (jsonMode) {
        console.log(JSON.stringify({ success: true, result: result ?? null }, null, 2));
      } else {
        command._doneTimer?.();
      }
      process.exitCode = process.exitCode && process.exitCode !== 0 ? process.exitCode : 0;
    } catch (error) {
      if (jsonMode) {
        console.log(JSON.stringify({ success: false, error: error?.message || String(error) }, null, 2));
      } else {
        command.error?.(`Command failed: ${error?.message || String(error)}`) || console.error(error);
        if (verbose) console.error(error?.stack || error);
      }
      process.exitCode = 1;
    }
  }

  printHelp() {
    const groups = this.registry.groups({ includeHidden: false });

    console.log('\n\x1b[33mRawNode Framework\x1b[0m 1.0.0\n');
    console.log('\x1b[33mUsage:\x1b[0m node raw [command] [arguments] [options]\n');

    for (const namespace of Object.keys(groups).sort()) {
      console.log(this._formatNamespace(namespace));
      const commands = groups[namespace].sort((a, b) => a.name.localeCompare(b.name));
      for (const cmd of commands) {
        const padded = String(cmd.signature || cmd.name).padEnd(34);
        console.log(`  ${padded} ${cmd.description || ''}`);
      }
      console.log('');
    }

    console.log('Global options:');
    console.log('  --quiet       Suppress non-error output');
    console.log('  --verbose     Show debug output');
    console.log('  --json        Output structured JSON (CI mode)');
  }

  async _autoLoad() {
    if (this._autoLoaded) return;
    this._autoLoaded = true;
    const dir = path.resolve(process.cwd(), 'src/console/commands');
    await this.loadCommandsFrom(dir);
  }

  _installSignalHandlers() {
    if (this._signalsInstalled) return;
    this._signalsInstalled = true;
    process.on('SIGINT', () => {
      console.log('\nInterrupted.');
      process.exit(130);
    });
    process.on('SIGTERM', () => process.exit(0));
  }

  _formatNamespace(ns) {
    const title = ns === 'general' ? 'General Commands' : `${ns} Commands`;
    return `\x1b[32m${title}\x1b[0m`;
  }
}

export default Kernel;
