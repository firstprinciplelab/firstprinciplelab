'use strict';

import { performance } from 'node:perf_hooks';
import {
  allowsBackgroundAutoStart,
  allowsTransportAutoStart,
  currentConsoleBootIntent,
  isConsoleServerCommand,
  runWithConsoleApplicationBootEmbargo,
  runWithConsoleBootIntent,
} from './ConsoleBootContext.js';

const DEFAULT_FOUNDATION_PROVIDERS = Object.freeze([
  'FoundationServiceProvider',
  'DotenvServiceProvider',
  'ConfigServiceProvider',
  'LoggerServiceProvider',
  'ColorServiceProvider',
]);

const NAMESPACE_PROVIDER_HINTS = Object.freeze({
  env: Object.freeze(['DotenvServiceProvider']),
  config: Object.freeze(['DotenvServiceProvider', 'ConfigServiceProvider']),
  mongo: Object.freeze(['MongoServiceProvider', 'BSONServiceProvider']),
  db: Object.freeze(['MongoServiceProvider', 'BSONServiceProvider']),
  rawmongo: Object.freeze(['MongoServiceProvider', 'BSONServiceProvider']),
  redis: Object.freeze(['RedisServiceProvider']),
  cache: Object.freeze(['CacheServiceProvider']),
  view: Object.freeze(['ViewServiceProvider']),
  frontend: Object.freeze(['FrontendStudioServiceProvider', 'ViewServiceProvider']),
  highlighter: Object.freeze(['CodeHighlighterServiceProvider']),
  reactive: Object.freeze(['FrontendStudioServiceProvider', 'ViewServiceProvider']),
  live: Object.freeze(['LiveServiceProvider']),
  events: Object.freeze(['EventServiceProvider']),
  event: Object.freeze(['EventServiceProvider']),
  session: Object.freeze(['SessionServiceProvider']),
  auth: Object.freeze(['AuthServiceProvider']),
  access: Object.freeze(['AccessServiceProvider']),
  hash: Object.freeze(['HashServiceProvider']),
  jwt: Object.freeze(['JwtServiceProvider']),
  validator: Object.freeze(['ValidatorServiceProvider']),
  faker: Object.freeze(['FakerServiceProvider']),
  filesystem: Object.freeze(['RNFSServiceProvider']),
  fs: Object.freeze(['RNFSServiceProvider']),
  storage: Object.freeze(['RNFSServiceProvider']),
  mail: Object.freeze(['MailServiceProvider']),
  phone: Object.freeze(['PhoneServiceProvider']),
  payment: Object.freeze(['PaymentServiceProvider']),
  http: Object.freeze(['HttpServiceProvider', 'HttpServerServiceProvider']),
  websocket: Object.freeze(['WebSocketServiceProvider']),
  ws: Object.freeze(['WebSocketServiceProvider']),
  tcp: Object.freeze(['TcpServiceProvider']),
  udp: Object.freeze(['UdpServiceProvider']),
  unified: Object.freeze(['UnifiedServerServiceProvider']),
  routes: Object.freeze(['RouteServiceProvider']),
  route: Object.freeze(['RouteServiceProvider']),
  test: Object.freeze(['TestServiceProvider']),
  pm: Object.freeze(['PMServiceProvider']),
});

const APPLICATION_BOOT_GUARD = Symbol.for('rawnode.console.application-boot-guard');

const NON_PROVIDER_OWNERS = new Set([
  '',
  'application',
  'application.discovery',
  'configuration',
  'kernel',
  'manifest',
  'provider',
  'rawnode.console',
  'console',
  'builtin',
]);

function isThenable(value) {
  return !!value && (typeof value === 'object' || typeof value === 'function')
    && typeof value.then === 'function';
}

function toArray(value) {
  if (value == null || value === false) return [];
  return Array.isArray(value) ? value.flat(Infinity) : [value];
}

function normalizeName(value) {
  return String(value || '').trim();
}

function providerReferenceId(reference) {
  if (reference == null) return null;
  if (typeof reference === 'string' || typeof reference === 'symbol') return reference;
  if (typeof reference === 'function') return reference.providerId || reference.id || reference.name || reference;
  return reference.id || reference.providerId || reference.name || reference.provider || null;
}

function hasBinding(target, key) {
  try { if (typeof target?.has === 'function' && target.has(key)) return true; } catch {}
  try { if (typeof target?.bound === 'function' && target.bound(key)) return true; } catch {}
  return false;
}

function bindingOwner(app, key) {
  for (const target of [app, app?.container]) {
    try {
      const owner = target?.bindingOwner?.(key);
      if (owner) return owner;
    } catch {}
  }
  return null;
}

function resolveSync(app, key) {
  for (const target of [app, app?.container]) {
    if (typeof target?.resolve !== 'function') continue;
    try { return target.resolve(key); } catch {}
  }
  return undefined;
}

async function resolveDependency(app, key, options = {}) {
  const useAsync = options.asyncProviderDependencies === true
    || app?.container?.profile?.asyncGraph === true;
  if (useAsync) {
    for (const target of [app, app?.container]) {
      try {
        if (typeof target?.makeAsync === 'function') return await target.makeAsync(key, options);
        if (typeof target?.resolveAsync === 'function') return await target.resolveAsync(key, options);
      } catch (error) {
        throw error;
      }
    }
  }
  for (const target of [app, app?.container]) {
    if (typeof target?.resolve !== 'function') continue;
    return target.resolve(key);
  }
  throw new Error(`Provider dependency [${String(key)}] cannot be resolved.`);
}

function stateOf(container, definition) {
  try { return container?.providerState?.(definition?.instance) || null; } catch { return null; }
}

function lifecycleContext(runtime, definition, phase, options = {}) {
  return Object.freeze({
    phase,
    signal: options.signal || null,
    definition: definition || null,
    container: runtime.container,
    providerManager: runtime.providerManager,
    bootstrapper: runtime.app?.bootstrapper || null,
    application: runtime.app,
    app: runtime.app,
    console: true,
    command: options.command || runtime.command || 'console',
    profile: options.profile || 'application',
    invocation: currentConsoleBootIntent(runtime.app),
    startTransports: allowsTransportAutoStart(runtime.app),
    startBackground: allowsBackgroundAutoStart(runtime.app),
    metadata: Object.freeze({
      source: 'rawnode.console.provider-runtime',
      selective: options.selective !== false,
      ...(options.metadata || {}),
    }),
  });
}

function providerError(definition, phase, cause) {
  const error = new Error(
    `Console provider lifecycle failed for [${definition?.name || definition?.id || 'Provider'}] during ${phase}(): ${cause?.message || cause}`,
  );
  error.name = 'ConsoleProviderLifecycleError';
  error.code = 'CONSOLE_PROVIDER_LIFECYCLE_FAILED';
  error.exitCode = 3;
  error.cause = cause;
  error.details = Object.freeze({
    provider: definition?.id || definition?.name || null,
    phase,
  });
  return error;
}

/**
 * Registration-only and selective provider lifecycle for RawNode Console.
 *
 * The normal Application.boot() intentionally boots the whole application.
 * Console commands need a different contract: all providers may register their
 * bindings and commands, but only the selected command's provider graph may be
 * initialized/booted. The exact `serve` command is the only native full-boot path.
 */
export class ConsoleProviderRuntime {
  constructor(options = {}) {
    this.app = options.application || options.app || null;
    this.container = options.container || this.app?.container || null;
    this.providerManager = options.providerManager || this.app?.providerManager || null;
    this.logger = options.logger || this.app?.logger || console;
    this.foundationProviders = Object.freeze([
      ...(options.foundationProviders || DEFAULT_FOUNDATION_PROVIDERS),
    ]);
    this.namespaceProviderHints = Object.freeze({
      ...NAMESPACE_PROVIDER_HINTS,
      ...(options.namespaceProviderHints || {}),
    });
    this.suppressLifecycleOutput = options.suppressLifecycleOutput !== false;
    this.discoverProviders = options.discoverProviders;
    this.command = 'console';
    this.prepared = false;
    this.closed = false;
    this.fullBooted = false;
    this._preparePromise = null;
    this._bootAllPromise = null;
    this._selectedPromises = new Map();
    this._registeredDefinitions = [];
    this._bootedDefinitions = new Set();
    this._initializedDefinitions = new Set();
    this._lifecycleRecords = [];
    this._installApplicationBootGuard();
  }

  setApplication(app) {
    this.app = app;
    this.container = app?.container || this.container;
    this.providerManager = app?.providerManager || this.providerManager;
    this._installApplicationBootGuard();
    return this;
  }

  configure(options = {}) {
    if (options.suppressLifecycleOutput !== undefined) {
      this.suppressLifecycleOutput = options.suppressLifecycleOutput !== false;
    }
    if (options.discoverProviders !== undefined) this.discoverProviders = options.discoverProviders === true;
    return this;
  }

  _installApplicationBootGuard() {
    const app = this.app;
    if (!app || app[APPLICATION_BOOT_GUARD]?.installed === true) return false;

    const originalBoot = typeof app.boot === 'function' ? app.boot : null;
    const originalReady = typeof app.ready === 'function' ? app.ready : null;
    if (!originalBoot && !originalReady) return false;

    const runtime = this;
    const guard = async function rawNodeConsoleApplicationBootGuard(options = {}) {
      const intent = currentConsoleBootIntent(this);
      if (!intent || intent.runtime !== 'console') return this;

      runtime._record('application-boot-call-suppressed', null, {
        command: intent.command,
        requestedProfile: options?.profile || options?.boot || null,
      });

      // BootProfileResolver has already prepared the selected command's provider
      // graph before invoking the handler. Legacy calls to app.boot()/ready()
      // must never widen that graph. Serve receives a full boot from the same
      // resolver before its explicit, capability-protected listener start.
      return this;
    };

    const guardedBoot = function guardedConsoleBoot(options = {}) {
      const intent = currentConsoleBootIntent(this);
      if (!intent || intent.runtime !== 'console') {
        return originalBoot ? originalBoot.call(this, options) : Promise.resolve(this);
      }
      return guard.call(this, options);
    };
    const guardedReady = function guardedConsoleReady(options = {}) {
      const intent = currentConsoleBootIntent(this);
      if (!intent || intent.runtime !== 'console') {
        if (originalReady) return originalReady.call(this, options);
        return originalBoot ? originalBoot.call(this, options) : Promise.resolve(this);
      }
      return guard.call(this, options);
    };

    try {
      if (originalBoot) Object.defineProperty(app, 'boot', { configurable: true, writable: true, value: guardedBoot });
      if (originalReady) Object.defineProperty(app, 'ready', { configurable: true, writable: true, value: guardedReady });
      Object.defineProperty(app, APPLICATION_BOOT_GUARD, {
        configurable: false,
        enumerable: false,
        writable: false,
        value: Object.freeze({ installed: true, originalBoot, originalReady }),
      });
      return true;
    } catch {
      return false;
    }
  }

  async prepare(options = {}) {
    if (this.closed) {
      this.closed = false;
      this.prepared = false;
    }
    if (this.app?.isBooted === true) return this._adoptBootedApplication();
    if (this.prepared) return this.app;
    if (this._preparePromise) return await this._preparePromise;
    this.command = String(options.command || this.command || 'console');

    const intent = currentConsoleBootIntent(this.app) || {
      command: this.command,
      profile: 'registration',
      correlationId: options.correlationId,
      tenant: options.tenant,
      metadata: {
        invokedAs: options.invokedAs || this.command,
        registrationOnly: true,
      },
    };

    const perform = () => this._withLifecycleOutput('register', options, async () => {
      await this._discover(options);
      await this._registerDefinitions(options);
      this.prepared = true;
      return this.app;
    });

    this._preparePromise = Promise.resolve(
      currentConsoleBootIntent(this.app)
        ? perform()
        : runWithConsoleBootIntent(intent, perform),
    ).finally(() => { this._preparePromise = null; });
    return await this._preparePromise;
  }

  /**
   * Perform an explicit server command through RawNode's native Application
   * lifecycle. Registration-only/selective boot remains exclusive to ordinary
   * console commands; a long-lived server must receive the exact application
   * boot semantics used outside the console runtime.
   */
  async bootNativeApplicationForServer(options = {}) {
    if (this.closed) throw new Error('ConsoleProviderRuntime is closed.');
    const command = String(options.command || this.command || 'serve').trim().toLowerCase();
    const active = currentConsoleBootIntent(this.app);
    const explicitlyOwned = active?.command === command && active?.allowTransportStart === true;
    if (!isConsoleServerCommand(command) && !explicitlyOwned) {
      const error = new Error(`Command [${command}] does not own the RawNode server lifecycle.`);
      error.code = 'CONSOLE_SERVER_BOOT_DENIED';
      error.exitCode = 5;
      throw error;
    }
    if (!this.app) throw new Error('ConsoleProviderRuntime has no application instance.');
    if (this.app.isBooted === true) return this._adoptBootedApplication();

    const guarded = this.app[APPLICATION_BOOT_GUARD];
    const nativeBoot = guarded?.originalBoot
      || (typeof this.app.boot === 'function' ? this.app.boot : null);
    if (typeof nativeBoot !== 'function') {
      throw new Error('RawNode application does not expose a boot() lifecycle.');
    }

    this.command = command;
    const intent = currentConsoleBootIntent(this.app) || {
      command,
      profile: 'full',
      correlationId: options.correlationId,
      tenant: options.tenant,
      metadata: {
        ...(options.metadata || {}),
        invokedAs: options.invokedAs || command,
        nativeApplicationBoot: true,
      },
    };
    const applicationBoot = { ...(options.applicationBoot || {}) };

    const perform = () => this._withLifecycleOutput('native-server-boot', options, async () => {
      await nativeBoot.call(this.app, applicationBoot);
      this._record('native-application-booted', null, { command });
      return this._adoptBootedApplication();
    });

    // Native application boot must suppress provider auto-start without
    // allowing the application graph to inherit a short-lived console ALS
    // context. The transient application/process embargo provides that split.
    return await runWithConsoleApplicationBootEmbargo(this.app, intent, perform);
  }

  _adoptBootedApplication() {
    const definitions = this._orderedDefinitions().filter((definition) => definition?.instance);
    this._registeredDefinitions = [...definitions];
    this._initializedDefinitions.clear();
    this._bootedDefinitions.clear();

    for (const definition of definitions) {
      const state = stateOf(this.container, definition)?.state || definition?.state || null;
      if (state === 'initialized' || state === 'booting' || state === 'ready') {
        this._initializedDefinitions.add(definition);
      }
      if (state === 'ready') this._bootedDefinitions.add(definition);
    }

    this.prepared = true;
    this.fullBooted = this.app?.isBooted === true;
    return this.app;
  }

  async _discover(options = {}) {
    const manager = this.providerManager;
    if (!manager || typeof manager.autoDiscoverProviders !== 'function') return;
    if (manager.__rawnodeConsoleDiscoveryComplete === true) return;
    const enabled = options.discoverProviders
      ?? this.discoverProviders
      ?? this.app?.options?.discoverProviders
      ?? true;
    if (!enabled) {
      manager.__rawnodeConsoleDiscoveryComplete = true;
      return;
    }
    await manager.autoDiscoverProviders(
      options.providerDirectory || this.app?.options?.providerDirectory || 'app/Providers',
      {
        rootPath: this.app?.rootPath || process.cwd(),
        ...(this.app?.options?.discovery || {}),
        ...(options.discovery || {}),
        failFast: options.failFast === true,
      },
    );
    manager.__rawnodeConsoleDiscoveryComplete = true;
  }

  async _registerDefinitions(options = {}) {
    const manager = this.providerManager;
    const container = this.container;
    if (!manager || !container || typeof manager.getProviders !== 'function') return;

    const definitions = manager.getProviders();
    const registrySnapshot = container.snapshotRegistry?.() || null;
    const providerStartIndex = container.providerCount?.()
      ?? container.getProviders?.().length
      ?? container._providers?.length
      ?? 0;
    const newlyRegistered = [];

    try {
      for (const definition of definitions) {
        if (definition.deferred) continue;
        if (definition.instance && stateOf(container, definition)) {
          if (!this._registeredDefinitions.includes(definition)) this._registeredDefinitions.push(definition);
          continue;
        }

        const ProviderClass = definition.provider;
        const dependencyKeys = Array.isArray(ProviderClass?.dependencies)
          ? ProviderClass.dependencies
          : [];
        const dependencies = [];
        for (const key of dependencyKeys) {
          dependencies.push(await resolveDependency(this.app, key, {
            asyncProviderDependencies: options.asyncProviderDependencies,
            timeoutMs: definition.timeoutMs || options.providerTimeoutMs,
            metadata: { provider: definition.id, phase: 'dependencies', console: true },
          }));
        }

        let instance;
        try {
          manager.markProviderState?.(definition, 'registering');
          instance = new ProviderClass(...dependencies);
          const context = lifecycleContext(this, definition, 'register', {
            ...options,
            profile: 'registration',
            selective: true,
          });
          const register = async () => {
            if (typeof instance.register !== 'function') return;
            const result = instance.register(context);
            if (isThenable(result)) await result;
          };
          const work = typeof container.registrationTransaction === 'function'
            ? container.registrationTransaction(definition.id, register)
            : register();
          await work;
        } catch (cause) {
          manager.markProviderState?.(definition, 'failed', cause);
          throw providerError(definition, 'register', cause);
        }

        definition.instance = instance;
        container.registerProvider?.(instance, {
          definition,
          initialState: 'registered',
          consolePrepared: true,
        });
        manager.markProviderState?.(definition, 'registered', null, instance);
        newlyRegistered.push(definition);
        this._registeredDefinitions.push(definition);
        this._record('registered', definition, { registrationOnly: true });
      }
    } catch (error) {
      try {
        await container.rollbackProviders?.(providerStartIndex, {
          context: lifecycleContext(this, null, 'rollback', options),
        });
      } catch {}
      try { if (registrySnapshot) container.restoreRegistry?.(registrySnapshot); } catch {}
      for (const definition of newlyRegistered) {
        definition.instance = null;
        manager.markProviderState?.(definition, 'declared');
      }
      this._registeredDefinitions = this._registeredDefinitions.filter(
        (definition) => !newlyRegistered.includes(definition),
      );
      throw error;
    }
  }

  async boot(descriptor = null, options = {}) {
    const profile = String(
      descriptor?.meta?.boot || descriptor?.boot || options.profile || 'application',
    ).toLowerCase();
    await this.prepare({
      ...options,
      command: descriptor?.meta?.name || descriptor?.name || options.command || this.command,
    });

    if (profile === 'none' || profile === 'registration') return this.app;
    if (profile === 'environment') {
      return await this.bootSelected(descriptor, {
        ...options,
        providers: [...toArray(options.providers), 'DotenvServiceProvider'],
      });
    }
    if (profile === 'config') {
      return await this.bootSelected(descriptor, {
        ...options,
        providers: [...toArray(options.providers), 'DotenvServiceProvider', 'ConfigServiceProvider'],
      });
    }
    if (profile === 'full') return await this.bootAll(descriptor, options);
    return await this.bootSelected(descriptor, options);
  }

  async bootSelected(descriptor = null, options = {}) {
    const selected = this.selectDefinitions(descriptor, options);
    if (!selected.length) return this.app;
    const key = selected.map((definition) => String(definition.id)).join('\u0000');
    if (this._selectedPromises.has(key)) return await this._selectedPromises.get(key);

    const work = this._withLifecycleOutput('boot-selected', options, async () => {
      await this._initialize(selected, options);
      await this._boot(selected, options);
      return this.app;
    });
    this._selectedPromises.set(key, Promise.resolve(work).finally(() => this._selectedPromises.delete(key)));
    return await this._selectedPromises.get(key);
  }

  async bootAll(descriptor = null, options = {}) {
    if (this.app?.isBooted === true) return this._adoptBootedApplication();
    if (this.fullBooted) return this.app;
    if (this._bootAllPromise) return await this._bootAllPromise;
    await this.prepare(options);
    const definitions = this._orderedDefinitions().filter((definition) => !definition.deferred && definition.instance);

    const intent = currentConsoleBootIntent(this.app) || {
      command: descriptor?.meta?.name || descriptor?.name || options.command || this.command,
      profile: 'full',
      allowTransportStart: false,
      allowTransportAutoStart: false,
      allowBackgroundStart: false,
      allowBackgroundAutoStart: false,
    };
    const work = () => this._withLifecycleOutput('boot-all', options, async () => {
      await this._initialize(definitions, { ...options, selective: false });
      await this._boot(definitions, { ...options, selective: false });
      this.fullBooted = true;
      if (this.app) {
        this.app.isBooted = true;
        if ('state' in this.app) this.app.state = 'ready';
      }
      const bootstrapper = this.app?.bootstrapper;
      if (bootstrapper) {
        bootstrapper.state = 'ready';
        bootstrapper.bootedAt ||= Date.now();
      }
      return this.app;
    });
    this._bootAllPromise = Promise.resolve(
      runWithConsoleApplicationBootEmbargo(this.app, intent, work),
    ).finally(() => { this._bootAllPromise = null; });
    return await this._bootAllPromise;
  }

  selectDefinitions(descriptor = null, options = {}) {
    const manager = this.providerManager;
    if (!manager || typeof manager.getProviders !== 'function') return [];
    const meta = descriptor?.meta || descriptor || {};
    const requested = new Set();
    const add = (value) => {
      for (const item of toArray(value)) {
        const normalized = normalizeName(providerReferenceId(item));
        if (normalized) requested.add(normalized);
      }
    };

    add(options.providers);
    add(meta.providers);
    add(meta.provider);

    const owner = normalizeName(descriptor?.owner || meta.owner);
    if (owner && !NON_PROVIDER_OWNERS.has(owner.toLowerCase())) add(owner);

    const binding = descriptor?.binding || meta.binding
      || (descriptor?.kind === 'binding' ? descriptor.source : null);
    if (binding) add(bindingOwner(this.app, binding));

    for (const service of [...toArray(meta.requires), ...toArray(meta.optional)]) {
      add(bindingOwner(this.app, service));
    }

    const namespace = String(meta.namespace || meta.name || '').split(':')[0].toLowerCase();
    add(this.namespaceProviderHints[namespace]);

    // Registration-only console commands should not boot ConsoleServiceProvider
    // again merely because their catalog owner is rawnode.console.
    if (!requested.size) return [];

    const definitions = this._orderedDefinitions();
    const selected = new Set();
    const resolve = (reference) => {
      if (!reference) return null;
      try {
        const direct = manager.resolveDefinition?.(reference);
        if (direct) return direct;
      } catch {}
      const needle = String(reference).toLowerCase();
      return definitions.find((definition) => (
        String(definition.id).toLowerCase() === needle
        || String(definition.name).toLowerCase() === needle
        || String(definition.provider?.name || '').toLowerCase() === needle
      )) || null;
    };

    const include = (definition, includeOptional = false) => {
      if (!definition || selected.has(definition) || definition.deferred) return;
      for (const dependency of definition.dependsOn || []) include(resolve(dependency), includeOptional);
      if (includeOptional) {
        for (const dependency of definition.optionalDependsOn || []) include(resolve(dependency), includeOptional);
      }
      selected.add(definition);
    };

    for (const name of this.foundationProviders) include(resolve(name), false);
    for (const reference of requested) include(resolve(reference), true);

    return definitions.filter((definition) => selected.has(definition) && definition.instance);
  }

  async _initialize(definitions, options = {}) {
    for (const definition of definitions) {
      const instance = definition.instance;
      if (!instance) continue;
      const state = stateOf(this.container, definition);
      if (state?.state === 'initialized' || state?.state === 'ready') {
        this._initializedDefinitions.add(definition);
        continue;
      }
      try {
        this.providerManager?.markProviderState?.(definition, 'initializing');
        this.container?.markProviderState?.(instance, 'initializing');
        const started = performance.now();
        if (typeof instance.init === 'function') {
          await instance.init(lifecycleContext(this, definition, 'init', {
            ...options,
            profile: 'application',
          }));
        }
        this.container?.markProviderState?.(instance, 'initialized');
        this.providerManager?.markProviderState?.(definition, 'initialized');
        this._initializedDefinitions.add(definition);
        this._record('initialized', definition, { durationMs: performance.now() - started });
      } catch (cause) {
        this.container?.markProviderState?.(instance, 'failed', cause);
        this.providerManager?.markProviderState?.(definition, 'failed', cause);
        throw providerError(definition, 'init', cause);
      }
    }
  }

  async _boot(definitions, options = {}) {
    for (const definition of definitions) {
      const instance = definition.instance;
      if (!instance) continue;
      const state = stateOf(this.container, definition);
      if (state?.state === 'ready') {
        this._bootedDefinitions.add(definition);
        continue;
      }
      try {
        this.providerManager?.markProviderState?.(definition, 'booting');
        this.container?.markProviderState?.(instance, 'booting');
        const started = performance.now();
        if (typeof instance.boot === 'function') {
          await instance.boot(lifecycleContext(this, definition, 'boot', {
            ...options,
            profile: options.selective === false ? 'full' : 'application',
          }));
        }
        this.container?.markProviderState?.(instance, 'ready');
        this.providerManager?.markProviderState?.(definition, 'ready');
        this._bootedDefinitions.add(definition);
        this._record('booted', definition, { durationMs: performance.now() - started });
      } catch (cause) {
        this.container?.markProviderState?.(instance, 'failed', cause);
        this.providerManager?.markProviderState?.(definition, 'failed', cause);
        throw providerError(definition, 'boot', cause);
      }
    }
  }

  _orderedDefinitions() {
    try { return this.providerManager?.getProviders?.() || []; } catch { return []; }
  }

  async shutdown(options = {}) {
    if (this.closed) return [];
    this.closed = true;
    const errors = [];
    const selected = new Set([...this._initializedDefinitions, ...this._bootedDefinitions]);
    const definitions = this._orderedDefinitions().filter((definition) => selected.has(definition)).reverse();

    try {
      await this._withLifecycleOutput('shutdown', options, async () => {
        for (const definition of definitions) {
          const instance = definition?.instance;
          if (!instance) continue;
          try {
            this.providerManager?.markProviderState?.(definition, 'stopping');
            this.container?.markProviderState?.(instance, 'stopping');
            const context = lifecycleContext(this, definition, 'teardown', options);
            if (typeof instance.teardown === 'function') await instance.teardown(context);
            else if (typeof instance.shutdown === 'function') await instance.shutdown(context);
            this.container?.markProviderState?.(instance, 'stopped');
            this.providerManager?.markProviderState?.(definition, 'stopped');
            this._record('torn-down', definition);
          } catch (error) {
            errors.push({ provider: definition.id || definition.name, error });
            this.container?.markProviderState?.(instance, 'failed', error);
            this.providerManager?.markProviderState?.(definition, 'failed', error);
            if (options.stopOnError === true) break;
          }
        }

        // Dispose only instantiated singleton services. Unresolved bindings from
        // registration-only providers remain inert and therefore have no close
        // side effects.
        try {
          const disposal = await this.container?.disposeSingletons?.({
            throwOnError: false,
            reason: 'console-invocation-shutdown',
          });
          if (Array.isArray(disposal)) errors.push(...disposal);
        } catch (error) { errors.push({ provider: 'container.singletons', error }); }
      });
    } finally {
      this.prepared = false;
      this.fullBooted = false;
      this._registeredDefinitions = [];
      this._initializedDefinitions.clear();
      this._bootedDefinitions.clear();
      this._selectedPromises.clear();
      if (this.app) this.app.isBooted = false;
    }
    if (errors.length && options.throwOnError === true) {
      const error = new AggregateError(errors.map((entry) => entry.error || entry), 'Console provider shutdown completed with errors.');
      error.code = 'CONSOLE_PROVIDER_SHUTDOWN_FAILED';
      throw error;
    }
    return errors;
  }

  snapshot() {
    return Object.freeze({
      prepared: this.prepared,
      fullBooted: this.fullBooted,
      registered: this._registeredDefinitions.map((definition) => String(definition.id)),
      initialized: [...this._initializedDefinitions].map((definition) => String(definition.id)),
      booted: [...this._bootedDefinitions].map((definition) => String(definition.id)),
      lifecycleRecords: this._lifecycleRecords.slice(-256),
    });
  }

  _record(event, definition, details = {}) {
    this._lifecycleRecords.push(Object.freeze({
      event,
      provider: String(definition?.id || definition?.name || 'Provider'),
      at: new Date().toISOString(),
      ...details,
    }));
    if (this._lifecycleRecords.length > 1024) this._lifecycleRecords.splice(0, this._lifecycleRecords.length - 1024);
  }

  async _withLifecycleOutput(phase, options, callback) {
    if (!this.suppressLifecycleOutput || options.lifecycleOutput === true || Number(options.verbose || 0) > 0) {
      return await callback();
    }

    const methods = ['debug', 'info', 'log', 'warn', 'error'];
    const originalConsole = new Map();
    const records = [];
    for (const method of methods) {
      if (typeof console[method] !== 'function') continue;
      originalConsole.set(method, console[method]);
      console[method] = (...args) => { records.push({ channel: method, args }); };
    }

    const originalStdoutWrite = process.stdout?.write;
    const originalStderrWrite = process.stderr?.write;
    const captureWrite = (channel, original) => function capturedLifecycleWrite(chunk, encoding, callbackFn) {
      const callback = typeof encoding === 'function' ? encoding : callbackFn;
      records.push({
        channel,
        text: Buffer.isBuffer(chunk) || chunk instanceof Uint8Array
          ? Buffer.from(chunk).toString(typeof encoding === 'string' ? encoding : 'utf8')
          : String(chunk ?? ''),
      });
      if (typeof callback === 'function') queueMicrotask(callback);
      return true;
    };
    try {
      if (typeof originalStdoutWrite === 'function') process.stdout.write = captureWrite('stdout', originalStdoutWrite);
      if (typeof originalStderrWrite === 'function') process.stderr.write = captureWrite('stderr', originalStderrWrite);
    } catch {}

    try {
      return await callback();
    } catch (error) {
      // Registration/boot diagnostics are useful only when the lifecycle fails.
      for (const record of records.slice(-200)) {
        try {
          if ('text' in record) {
            const write = record.channel === 'stderr' ? originalStderrWrite : originalStdoutWrite;
            write?.call(record.channel === 'stderr' ? process.stderr : process.stdout, record.text);
          } else {
            (originalConsole.get(record.channel) || originalConsole.get('log'))?.(...record.args);
          }
        } catch {}
      }
      throw error;
    } finally {
      for (const [method, fn] of originalConsole) console[method] = fn;
      try { if (typeof originalStdoutWrite === 'function') process.stdout.write = originalStdoutWrite; } catch {}
      try { if (typeof originalStderrWrite === 'function') process.stderr.write = originalStderrWrite; } catch {}
      if (records.length) {
        this._lifecycleRecords.push(Object.freeze({
          event: 'output-suppressed',
          phase,
          count: records.length,
          at: new Date().toISOString(),
        }));
      }
    }
  }

}

export default ConsoleProviderRuntime;
