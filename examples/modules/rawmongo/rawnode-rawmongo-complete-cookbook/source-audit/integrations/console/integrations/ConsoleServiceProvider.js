'use strict';

import { Command } from '../Command.js';
import { CommandRegistry } from '../CommandRegistry.js';
import { Kernel } from '../Kernel.js';
import { CONSOLE_COMMAND_CATALOG } from '../commands/catalog.js';
import { EnvFileManager } from '../env/EnvFileManager.js';
import { EnvMigrationManager } from '../env/EnvMigrationManager.js';
import { ConsoleConfiguration } from '../foundation/ConsoleConfiguration.js';
import { ConsoleManager } from '../foundation/ConsoleManager.js';
import { ConsoleIO } from '../io/ConsoleIO.js';
import { ConsoleMetrics } from '../diagnostics/ConsoleMetrics.js';
import { ConsoleAudit } from '../diagnostics/ConsoleAudit.js';
import { ConsoleFlightRecorder } from '../diagnostics/ConsoleFlightRecorder.js';
import { CommandRunner } from '../execution/CommandRunner.js';
import { CompletionGenerator } from '../completion/CompletionGenerator.js';
import { CommandManifest } from '../registry/CommandManifest.js';
import { Schedule } from '../scheduling/Schedule.js';
import { SchedulerRuntime } from '../scheduling/SchedulerRuntime.js';
import { ConsoleExtensionRegistry } from '../extensions/ConsoleExtensionRegistry.js';
import { RecipeRegistry } from '../recipes/RecipeRegistry.js';
import { RecipeRunner } from '../recipes/RecipeRunner.js';
import { CommandProgressBus } from '../realtime/CommandProgressBus.js';
import { TenantCommandRunner } from '../tenancy/TenantCommandRunner.js';
import { MessageCatalog } from '../i18n/MessageCatalog.js';
import { ConsoleControlPlane } from '../control/ConsoleControlPlane.js';
import { GenerationManager } from '../generation/GenerationManager.js';
import { StubRegistry } from '../generation/StubRegistry.js';
import { BootProfileResolver } from '../execution/BootProfileResolver.js';
import { ConsoleProviderRuntime } from '../execution/ConsoleProviderRuntime.js';
import { NamespaceRegistry } from '../navigation/NamespaceRegistry.js';
import { ConsoleNavigatorService } from '../navigation/ConsoleNavigatorService.js';
import { installRuntimeStartGuard, runtimeStartGuardSnapshot } from '../../foundation/lifecycle/RuntimeStartGuard.js';

const ENV_COMMANDS = Object.freeze(CONSOLE_COMMAND_CATALOG.filter((descriptor) => descriptor.namespace === 'env'));
const LIVE_COMMANDS = Object.freeze(CONSOLE_COMMAND_CATALOG.filter((descriptor) => descriptor.namespace === 'live'));

function safeResolve(app, key, fallback = null) {
  try { return app?.resolve?.(key) ?? app?.container?.resolve?.(key) ?? fallback; }
  catch { return fallback; }
}
async function safeResolveAsync(app, key, fallback = null) {
  try {
    if (typeof app?.resolveAsync === 'function') return await app.resolveAsync(key);
    if (typeof app?.container?.resolveAsync === 'function') return await app.container.resolveAsync(key);
    return safeResolve(app, key, fallback);
  } catch { return fallback; }
}
function has(app, key) {
  try { return !!(app?.has?.(key) || app?.bound?.(key) || app?.container?.has?.(key) || app?.container?.bound?.(key)); }
  catch { return false; }
}
function singleton(app, key, factory) {
  if (has(app, key)) return false;
  if (typeof app?.singleton === 'function') app.singleton(key, factory);
  else if (typeof app?.container?.singleton === 'function') app.container.singleton(key, factory);
  else if (typeof app?.bind === 'function') app.bind(key, factory, { singleton: true });
  else throw new Error(`ConsoleServiceProvider cannot bind [${key}].`);
  return true;
}
function alias(app, aliasKey, target) {
  try { if (typeof app?.alias === 'function') return app.alias(aliasKey, target); } catch {}
  try { return app?.container?.alias?.(aliasKey, target); } catch { return undefined; }
}
function installTagFacades(app) {
  if (!app?.container) return;
  if (typeof app.tag !== 'function' && typeof app.container.tag === 'function') app.tag = (key, ...tags) => app.container.tag(key, ...tags);
  if (typeof app.tagged !== 'function' && typeof app.container.tagged === 'function') app.tagged = (tag) => app.container.tagged(tag);
  if (typeof app.keysTagged !== 'function' && typeof app.container.keysTagged === 'function') app.keysTagged = (tag) => app.container.keysTagged(tag);
}
function taggedKeys(app, tag) {
  try {
    const values = app?.keysTagged?.(tag) ?? app?.container?.keysTagged?.(tag) ?? [];
    return [...new Set(Array.from(values || [], String))];
  } catch { return []; }
}
async function dispatch(app, event, payload) {
  const events = safeResolve(app, 'events');
  try {
    if (typeof events?.dispatchAsync === 'function') return await events.dispatchAsync(event, payload);
    if (typeof events?.dispatch === 'function') return await events.dispatch(event, payload);
    return events?.emit?.(event, payload);
  } catch { return undefined; }
}
function log(app, level, message, data = undefined) {
  const logger = safeResolve(app, 'logger', console) || console;
  try { (logger[level] || logger.log || console.log).call(logger, message, data); } catch {}
}
function processCommandName(argv) {
  const values = Array.from(argv || [], String);
  const start = values.length >= 2 ? 2 : 0;
  const globalsWithValue = new Set(['--format', '--profile', '--timeout', '--tenant', '--correlation-id']);
  for (let index = start; index < values.length; index++) {
    const token = values[index];
    if (token === '--') return String(values[index + 1] || '').toLowerCase();
    if (!token.startsWith('-') || /^-\d/.test(token)) return String(token).toLowerCase();
    const option = token.includes('=') ? token.slice(0, token.indexOf('=')) : token;
    if (globalsWithValue.has(option) && !token.includes('=')) index++;
  }
  return '';
}
function createProgressBridge(app, configuration) {
  const bridgeEvents = configuration.get('progress.bridgeEvents', true);
  const bridgeRedis = configuration.get('progress.bridgeRedis', false);
  const explicitBinding = configuration.get('progress.bridgeBinding', 'events');
  return {
    async publish(channel, message) {
      let parsed = message;
      try { parsed = typeof message === 'string' ? JSON.parse(message) : message; } catch {}
      if (bridgeEvents) {
        const events = safeResolve(app, explicitBinding === 'events' ? 'events' : explicitBinding, null);
        try {
          if (typeof events?.dispatchAsync === 'function') await events.dispatchAsync('console:progress', parsed);
          else if (typeof events?.dispatch === 'function') await events.dispatch('console:progress', parsed);
          else events?.emit?.('console:progress', parsed);
        } catch {}
      }
      if (bridgeRedis) {
        const redis = safeResolve(app, explicitBinding !== 'events' ? explicitBinding : 'redis', null)
          || safeResolve(app, 'redis.publisher', null);
        try { await redis?.publish?.(channel, typeof message === 'string' ? message : JSON.stringify(message)); } catch {}
      }
    },
  };
}

/**
 * The single canonical RawNode Console provider.
 * Both historical provider entrypoints re-export this class so lifecycle and
 * registration can never drift again.
 */
export class ConsoleServiceProvider {
  static dependencies = ['app'];
  static priority = 1000;
  static provides = Object.freeze([
    'console', 'console.manager', 'console.configuration', 'console.config', 'console.settings',
    'console.provider-runtime', 'console.boot-resolver', 'console.runtime-start-guard',
    'console.registry', 'command.registry', 'console.kernel', 'command.kernel', 'console.runner',
    'console.namespaces', 'console.command-tree', 'console.search-index', 'console.navigator', 'console.navigator.factory',
    'console.completion', 'console.manifest', 'console.schedule', 'console.scheduler', 'console.io', 'console.io.factory',
    'console.metrics', 'console.audit', 'console.flight-recorder', 'console.progress',
    'console.extensions', 'console.recipes', 'console.recipe-runner', 'console.tenant-runner',
    'console.messages', 'console.control-plane', 'console.generation', 'console.stubs',
    'console.env', 'console.env.migrations', 'env.console', 'env.migrations',
    'console.health', 'console.run', 'console.commands', 'console.commands.core',
    'console.commands.env', 'console.commands.live', 'commands', 'artisan',
    'ConsoleCommandRegistry', 'ConsoleKernel', 'ConsoleCommand',
  ]);

  constructor(app) { this.app = app; this.configuration = null; this._booted = false; }

  register() {
    const app = this.app;
    installTagFacades(app);
    this.configuration = ConsoleConfiguration.fromApplication(app);
    const configuration = this.configuration;
    installRuntimeStartGuard();

    singleton(app, 'console.runtime-start-guard', () => runtimeStartGuardSnapshot());
    singleton(app, 'console.provider-runtime', () => new ConsoleProviderRuntime({
      application: app,
      suppressLifecycleOutput: configuration.get('execution.suppressLifecycleOutput', true),
      discoverProviders: configuration.get('discover.enabled', true),
    }));
    singleton(app, 'console.boot-resolver', () => new BootProfileResolver({
      application: app,
      providerRuntime: app.resolve('console.provider-runtime'),
      defaultProfile: 'application',
      suppressTransportAutoStart: configuration.get('execution.suppressTransportAutoStart', true),
      suppressBackgroundAutoStart: configuration.get('execution.suppressBackgroundAutoStart', true),
    }));

    singleton(app, 'console.configuration', () => configuration);
    singleton(app, 'console.config', () => configuration);
    singleton(app, 'console.settings', () => configuration);
    singleton(app, 'console.metrics', () => new ConsoleMetrics(configuration.get('metrics')));
    singleton(app, 'console.audit', () => new ConsoleAudit({
      ...configuration.get('audit'),
      redaction: { keys: configuration.get('security.redact') },
    }));
    singleton(app, 'console.flight-recorder', () => new ConsoleFlightRecorder({
      ...configuration.get('flightRecorder'),
      redaction: { keys: configuration.get('security.redact') },
    }));
    singleton(app, 'console.io.factory', () => (options = {}) => new ConsoleIO({ ...configuration.get('io'), ...options }));
    singleton(app, 'console.io', () => app.resolve('console.io.factory')({ format: 'auto' }));
    singleton(app, 'console.messages', () => new MessageCatalog(configuration.get('i18n')));
    singleton(app, 'console.namespaces', () => new NamespaceRegistry({
      namespaces: configuration.get('navigation.namespaces', {}),
      duplicatePolicy: 'replace',
    }));
    singleton(app, 'console.extensions', () => new ConsoleExtensionRegistry(configuration.get('extensions')));
    singleton(app, 'console.progress', () => new CommandProgressBus({
      ...configuration.get('progress'),
      bridge: createProgressBridge(app, configuration),
      redaction: { keys: configuration.get('security.redact') },
    }));
    singleton(app, 'console.stubs', () => new StubRegistry({ duplicate: configuration.get('extensions.duplicatePolicy', 'error') }));
    singleton(app, 'console.generation', () => new GenerationManager({
      root: configuration.get('root'),
      storage: configuration.get('generation.storage'),
      allowedRoots: configuration.get('generation.allowedRoots'),
      fsync: configuration.get('generation.fsync', true),
      backup: configuration.get('generation.backup', true),
      followSymlinks: configuration.get('generation.followSymlinks', false),
      stubs: app.resolve('console.stubs'),
    }));

    singleton(app, 'console.env', () => new EnvFileManager(app));
    singleton(app, 'console.env.migrations', () => new EnvMigrationManager(app));
    alias(app, 'env.console', 'console.env');
    alias(app, 'env.migrations', 'console.env.migrations');

    singleton(app, 'console.registry', () => {
      const registry = new CommandRegistry(app, {
        profile: configuration.get('profile'),
        compatibility: configuration.profile,
        strict: configuration.get('strict'),
        duplicatePolicy: configuration.get('commands.duplicatePolicy'),
        aliasConflictPolicy: configuration.get('commands.aliasConflictPolicy'),
      });
      registry.addMany(CONSOLE_COMMAND_CATALOG, {
        owner: 'rawnode.console', registration: 'builtin', priority: 80, allowConstructorProbe: false,
      });
      return registry;
    });
    singleton(app, 'command.registry', () => app.resolve('console.registry'));
    singleton(app, 'console.navigator', () => new ConsoleNavigatorService({
      registry: app.resolve('console.registry'),
      namespaceRegistry: app.resolve('console.namespaces'),
      configuration,
      ioFactory: app.resolve('console.io.factory'),
    }));
    singleton(app, 'console.navigator.factory', () => (io, options = {}) => app.resolve('console.navigator').create(io, options));
    singleton(app, 'console.command-tree', () => (options = {}) => app.resolve('console.navigator').tree(options));
    singleton(app, 'console.search-index', () => (options = {}) => app.resolve('console.navigator').searchIndex(options));

    singleton(app, 'console.kernel', () => new Kernel(app, {
      configuration,
      registry: app.resolve('console.registry'),
      commands: CONSOLE_COMMAND_CATALOG,
      ioFactory: app.resolve('console.io.factory'),
      metrics: app.resolve('console.metrics'),
      audit: app.resolve('console.audit'),
      flightRecorder: app.resolve('console.flight-recorder'),
      bootResolver: app.resolve('console.boot-resolver'),
      navigator: app.resolve('console.navigator'),
      registerCore: false,
    }));
    singleton(app, 'command.kernel', () => app.resolve('console.kernel'));
    singleton(app, 'console.runner', () => new CommandRunner({ app, kernel: app.resolve('console.kernel') }));
    singleton(app, 'console.completion', () => new CompletionGenerator(app.resolve('console.registry'), {
      extensions: app.resolve('console.extensions'),
    }));
    singleton(app, 'console.manifest', () => CommandManifest);
    singleton(app, 'console.schedule', () => new Schedule({ app }));
    singleton(app, 'console.scheduler', () => new SchedulerRuntime({
      app,
      schedule: app.resolve('console.schedule'),
      runner: app.resolve('console.manager'),
      environment: configuration.get('env'),
      concurrency: configuration.get('schedule.concurrency', 4),
      historyLimit: configuration.get('schedule.historyLimit', 256),
      outputLimitBytes: configuration.get('schedule.outputLimitBytes', 4 * 1024 * 1024),
      lockPrefix: configuration.get('schedule.lockPrefix', 'rawnode:console:schedule:'),
      progress: app.resolve('console.progress'),
    }));
    singleton(app, 'console.recipes', () => new RecipeRegistry());
    singleton(app, 'console.recipe-runner', () => new RecipeRunner({
      manager: app.resolve('console.manager'),
      registry: app.resolve('console.recipes'),
      progress: app.resolve('console.progress'),
      maxDepth: configuration.get('recipes.maxDepth', 16),
      outputLimitBytes: configuration.get('io.maxCapturedBytes', 4 * 1024 * 1024),
    }));
    singleton(app, 'console.tenant-runner', () => new TenantCommandRunner({
      manager: app.resolve('console.manager'),
      concurrency: configuration.get('tenancy.concurrency', 4),
      outputLimitBytes: configuration.get('tenancy.outputLimitBytes', 4 * 1024 * 1024),
      progress: app.resolve('console.progress'),
    }));
    singleton(app, 'console.control-plane', () => new ConsoleControlPlane({
      ...configuration.get('controlPlane'),
      manager: app.resolve('console.manager'),
      audit: app.resolve('console.audit'),
      progress: app.resolve('console.progress'),
      authenticate: safeResolve(app, 'console.control-plane.authenticate', null)
        || safeResolve(app, 'console.control.authenticate', null),
      authorize: safeResolve(app, 'console.control-plane.authorize', null)
        || safeResolve(app, 'console.control.authorize', null),
    }));

    singleton(app, 'console.manager', () => new ConsoleManager({
      app,
      configuration,
      registry: app.resolve('console.registry'),
      kernelFactory: () => app.resolve('console.kernel'),
      metrics: app.resolve('console.metrics'),
      audit: app.resolve('console.audit'),
      flightRecorder: app.resolve('console.flight-recorder'),
      bootResolver: app.resolve('console.boot-resolver'),
      navigator: app.resolve('console.navigator'),
    }));

    singleton(app, 'console', () => app.resolve('console.manager'));
    singleton(app, 'commands', () => app.resolve('console.manager'));
    singleton(app, 'artisan', () => app.resolve('console.manager'));
    singleton(app, 'console.commands', () => [...CONSOLE_COMMAND_CATALOG]);
    singleton(app, 'console.commands.core', () => [...CONSOLE_COMMAND_CATALOG]);
    singleton(app, 'console.commands.env', () => [...ENV_COMMANDS]);
    singleton(app, 'console.commands.live', () => [...LIVE_COMMANDS]);
    singleton(app, 'console.health', () => () => app.resolve('console.manager').health());
    singleton(app, 'console.run', () => (argv = process.argv, options = {}) => app.resolve('console.manager').run(argv, options));
    singleton(app, 'ConsoleCommandRegistry', () => CommandRegistry);
    singleton(app, 'ConsoleKernel', () => Kernel);
    singleton(app, 'ConsoleCommand', () => Command);

    alias(app, 'consoleRegistry', 'console.registry');
    alias(app, 'commandRegistry', 'command.registry');
    alias(app, 'consoleKernel', 'console.kernel');
    if (configuration.get('exposeAppHelpers', true)) this._installApplicationHelpers(app);
  }

  async boot() {
    const configuration = this.configuration || safeResolve(this.app, 'console.configuration');
    await dispatch(this.app, 'console:provider:booting', {
      profile: configuration.get('profile'), environment: configuration.get('env'),
    });
    if (!configuration.get('enabled', true)) {
      await dispatch(this.app, 'console:provider:disabled', {});
      return;
    }

    try {
      const manager = this.app.resolve('console.manager');
      await this._registerTaggedNamespaces(configuration);
      await this._registerTaggedExtensions(manager, configuration);
      await this._registerTaggedRecipes(configuration);
      if (configuration.get('commands.finalizeOnBoot', true)) {
        const requested = processCommandName(process.argv);
        await manager.finalize({ allowMissingManifest: ['console:cache', 'console:clear'].includes(requested) });
      }
      const hardened = ['production', 'prod', 'strict'].includes(String(configuration.get('env')).toLowerCase())
        || ['production', 'strict'].includes(configuration.get('profile'));
      if (hardened && configuration.get('extensions.freezeInProduction', true)) safeResolve(this.app, 'console.extensions')?.freeze?.();
      if (hardened && configuration.get('recipes.freezeInProduction', true)) safeResolve(this.app, 'console.recipes')?.freeze?.();
      const health = manager.health();
      if (configuration.get('health.onBoot') && !health.ok) throw Object.assign(new Error('Console health check failed.'), { health });
      this._booted = true;
      if (configuration.get('bootSummary')) {
        // log(this.app, 'info', `[ConsoleServiceProvider] Ready: ${health.commandCount} commands (profile=${health.profile}, registry=${health.registry.state}).`);
      }
      await dispatch(this.app, 'console:provider:ready', health);
    } catch (error) {
      await dispatch(this.app, 'console:provider:failed', { error: { name: error.name, code: error.code || null, message: error.message } });
      log(this.app, 'error', `[ConsoleServiceProvider] Boot failed: ${error.message}`);
      if (configuration.get('failFast')) throw error;
    }
  }

  async _registerTaggedNamespaces(configuration) {
    if (!configuration.get('navigation.enabled', true)) return;
    const namespaces = this.app.resolve('console.namespaces');
    const tag = configuration.get('navigation.namespaceTag', 'console.namespace');
    for (const key of taggedKeys(this.app, tag)) {
      const value = await safeResolveAsync(this.app, key, null);
      for (const item of Array.isArray(value) ? value : [value]) {
        if (!item) continue;
        const name = item.name || item.namespace || key.replace(/^console\.namespace\./, '');
        namespaces.register(name, {
          ...item,
          owner: this.app.bindingOwner?.(key) || item.owner || key,
        }, { replace: true });
      }
    }
  }

  async _registerTaggedExtensions(manager, configuration) {
    if (!configuration.get('extensions.enabled', true)) return;
    const registry = this.app.resolve('console.extensions');
    for (const key of taggedKeys(this.app, configuration.get('extensions.tag', 'console.extension'))) {
      const extension = await safeResolveAsync(this.app, key, null);
      if (!extension) continue;
      const name = extension.name || key.replace(/^console\.extension\./, '');
      const record = registry.register(name, extension, {
        capabilities: extension.capabilities || [],
        priority: extension.priority,
        owner: this.app.bindingOwner?.(key) || extension.owner || key,
      });
      const implementation = record.implementation;
      if (typeof implementation?.register === 'function') {
        await implementation.register({ app: this.app, manager, registry: this.app.resolve('console.registry'), extensions: registry });
      }
      if (record.capabilities.includes('middleware')) {
        const middleware = implementation.middleware || implementation.handle || (typeof implementation === 'function' ? implementation : null);
        if (middleware) manager.use(middleware);
      }
    }
  }

  async _registerTaggedRecipes(configuration) {
    if (!configuration.get('recipes.enabled', true)) return;
    const registry = this.app.resolve('console.recipes');
    for (const key of taggedKeys(this.app, configuration.get('recipes.tag', 'console.recipe'))) {
      const value = await safeResolveAsync(this.app, key, null);
      for (const item of Array.isArray(value) ? value : [value]) {
        if (!item) continue;
        const name = item.name || key.replace(/^console\.recipe\./, '');
        const definition = item.definition || item.recipe || item;
        if (!registry.has(name)) registry.define(name, definition);
      }
    }
  }

  async teardown() {
    await dispatch(this.app, 'console:provider:tearing-down', {});
    try {
      await safeResolve(this.app, 'console.scheduler')?.close?.();
      safeResolve(this.app, 'console.control-plane')?.close?.();
      safeResolve(this.app, 'console.progress')?.clear?.();
      await safeResolve(this.app, 'console.manager')?.close?.();
    } finally {
      this._booted = false;
      await dispatch(this.app, 'console:provider:closed', {});
    }
  }

  _installApplicationHelpers(app) {
    if (typeof app.console !== 'function') app.console = () => app.resolve('console.manager');
    if (typeof app.artisan !== 'function') app.artisan = () => app.resolve('console.manager');
    if (typeof app.command !== 'function') app.command = (commandLike, options = {}) => { app.resolve('console.manager').command(commandLike, options); return app; };
    if (typeof app.commands !== 'function') app.commands = (...commands) => { app.resolve('console.manager').commands(...commands); return app; };
    if (typeof app.runCommand !== 'function') app.runCommand = (name, args = [], options = {}) => app.resolve('console.manager').runCommand(name, args, options);
    if (typeof app.schedule !== 'function') app.schedule = () => app.resolve('console.schedule');
    if (typeof app.recipe !== 'function') app.recipe = (name, definition) => { app.resolve('console.recipes').define(name, definition); return app; };
    if (typeof app.runRecipe !== 'function') app.runRecipe = (name, options = {}) => app.resolve('console.recipe-runner').run(name, options);
    if (typeof app.consoleExtension !== 'function') app.consoleExtension = (name, extension, options = {}) => { app.resolve('console.extensions').register(name, extension, options); return app; };
    if (typeof app.consoleNamespace !== 'function') app.consoleNamespace = (name, metadata = {}) => { app.resolve('console.namespaces').register(name, { ...metadata, owner: metadata.owner || 'application' }, { replace: true }); return app; };
    if (typeof app.consoleTree !== 'function') app.consoleTree = (path = '', options = {}) => app.resolve('console.navigator').catalog(path, options);
    if (typeof app.consoleProgress !== 'function') app.consoleProgress = (correlationId, event, payload = {}) => app.resolve('console.progress').publish(correlationId, event, payload);
    if (typeof app.executeConsoleRequest !== 'function') app.executeConsoleRequest = (request, credentials = null) => app.resolve('console.control-plane').execute(request, credentials);
    if (typeof app.runCommandForTenants !== 'function') app.runCommandForTenants = (command, tenants, args = [], options = {}) => app.resolve('console.tenant-runner').run(command, tenants, args, options);
    if (typeof app.generation !== 'function') app.generation = () => app.resolve('console.generation');
  }
}

export { CONSOLE_COMMAND_CATALOG, ENV_COMMANDS, LIVE_COMMANDS };
export default ConsoleServiceProvider;
