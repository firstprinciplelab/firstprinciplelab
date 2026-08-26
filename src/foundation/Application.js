'use strict';
// src/foundation/Application.js

import { createRequire } from 'node:module';
import path from 'node:path';

import ServiceContainer from './ServiceContainer.js';
import ServiceProviderManager from './ServiceProviderManager.js';
import Bootstrapper from './Bootstrapper.js';
import { APPLICATION_STATES } from './lifecycle/ApplicationState.js';
import { FoundationServiceProvider } from './providers/FoundationServiceProvider.js';
import { currentInvocationContext } from './lifecycle/InvocationContext.js';
import { ConsoleProviderRuntime } from '#console/execution/ConsoleProviderRuntime.js';

import { Kernel } from '#routes/http/Kernel.js';
import { Router } from '#routes/http/Router.js';
import { Facade } from '#support/Facade.js';



import AxiosServiceProvider from '#providers/AxiosServiceProvider.js';
import UnifiedServerServiceProvider from '#providers/UnifiedServerServiceProvider.js';

import { LoggerServiceProvider } from '#providers/LoggerServiceProvider.js';
import { ColorServiceProvider } from '#providers/ColorServiceProvider.js';


import BSONServiceProvider from '#providers/BSONServiceProvider.js';
import PhoneServiceProvider from '#providers/PhoneServiceProvider.js';
import PaymentServiceProvider from '#providers/PaymentServiceProvider.js';
import PMServiceProvider from '#providers/PMServiceProvider.js';
import MonitorServiceProvider from '#providers/MonitorServiceProvider.js';
import SdspaServiceProvider from '#providers/SdspaServiceProvider.js';
import ConsoleServiceProvider from '#console/ConsoleServiceProvider.js';
import FrontendStudioServiceProvider from '#providers/FrontendStudioServiceProvider.js';
import AccessServiceProvider from '#providers/AccessServiceProvider.js';
import SecurityServiceProvider from '#providers/SecurityServiceProvider.js';
import MiddlewareServiceProvider from '#providers/MiddlewareServiceProvider.js';
import LiveServiceProvider from '#live/src/LiveServiceProvider.js';
import HttpServiceProvider from '#providers/HttpServiceProvider.js';
// <rawnode-http-studio:import>
import HttpStudioServiceProvider from '#providers/HttpStudioServiceProvider.js';
// </rawnode-http-studio:import>
import { HttpServerServiceProvider } from '#providers/HttpServerServiceProvider.js';
import { RNFSServiceProvider } from '#providers/RNFSServiceProvider.js';
import { MailServiceProvider } from '#providers/MailServiceProvider.js';
import { SessionServiceProvider } from '#providers/SessionServiceProvider.js';
import { MongoServiceProvider } from '#providers/MongoServiceProvider.js';
import { FakerServiceProvider } from '#providers/FakerServiceProvider.js';
import { ValidatorServiceProvider } from '#providers/ValidatorServiceProvider.js';
import { ViewServiceProvider } from '#providers/ViewServiceProvider.js';
import { RouteServiceProvider } from '#providers/RouteServiceProvider.js';
import { CacheServiceProvider } from '#providers/CacheServiceProvider.js';
import { ConfigServiceProvider } from '#providers/ConfigServiceProvider.js';
import { DotenvServiceProvider } from '#providers/DotenvServiceProvider.js';
import { HashServiceProvider } from '#providers/HashServiceProvider.js';
import { JwtServiceProvider } from '#providers/JwtServiceProvider.js';
import { WebSocketServiceProvider } from '#providers/WebSocketServiceProvider.js';
import { RedisServiceProvider } from '#providers/RedisServiceProvider.js';
import { TcpServiceProvider } from '#providers/TcpServiceProvider.js';
import { UdpServiceProvider } from '#providers/UdpServiceProvider.js';
import { EventServiceProvider } from '#providers/EventServiceProvider.js';
import { AuthServiceProvider } from '#providers/AuthServiceProvider.js';
import MicroserviceServiceProvider from '#providers/MicroserviceServiceProvider.js';

import TestServiceProvider from '#providers/TestServiceProvider.js';
import EditorServiceProvider from '#providers/EditorServiceProvider.js';
import CodeHighlighterServiceProvider from '#providers/CodeHighlighterServiceProvider.js';

const require = createRequire(import.meta.url);

const CORE_PROVIDERS = Object.freeze([
  { provider: FoundationServiceProvider, profiles: ['minimal', 'http', 'api', 'realtime', 'testing', 'full'] },
  { provider: DotenvServiceProvider, profiles: ['minimal', 'http', 'api', 'realtime', 'testing', 'full'] },
  { provider: LoggerServiceProvider, profiles: ['minimal', 'http', 'api', 'realtime', 'testing', 'full'] },
  { provider: ConfigServiceProvider, profiles: ['minimal', 'http', 'api', 'realtime', 'testing', 'full'] },
  { provider: ColorServiceProvider, profiles: ['minimal', 'http', 'api', 'realtime', 'testing', 'full'] },
  { provider: MongoServiceProvider, profiles: ['api', 'realtime', 'testing', 'full'] },
  { provider: BSONServiceProvider, profiles: ['api', 'realtime', 'testing', 'full'] },
  { provider: FakerServiceProvider, profiles: ['testing', 'full'] },
  { provider: RedisServiceProvider, profiles: ['api', 'realtime', 'testing', 'full'] },
  { provider: HttpServiceProvider, profiles: ['http', 'api', 'realtime', 'testing', 'full'] },
// <rawnode-http-studio:provider>
  { provider: HttpStudioServiceProvider, profiles: ['http', 'api', 'realtime', 'testing', 'full'] },
// </rawnode-http-studio:provider>
  { provider: HttpServerServiceProvider, profiles: ['http', 'api', 'realtime', 'testing', 'full'] },
  { provider: SessionServiceProvider, profiles: ['http', 'api', 'realtime', 'testing', 'full'] },
  { provider: AuthServiceProvider, profiles: ['http', 'api', 'realtime', 'testing', 'full'] },
  { provider: ValidatorServiceProvider, profiles: ['http', 'api', 'realtime', 'testing', 'full'] },
  { provider: ViewServiceProvider, profiles: ['http', 'realtime', 'testing', 'full'] },
  { provider: JwtServiceProvider, profiles: ['api', 'realtime', 'testing', 'full'] },
  { provider: TcpServiceProvider, profiles: ['realtime', 'testing', 'full'] },
  { provider: UdpServiceProvider, profiles: ['realtime', 'testing', 'full'] },
  { provider: EventServiceProvider, profiles: ['minimal', 'http', 'api', 'realtime', 'testing', 'full'] },
  { provider: WebSocketServiceProvider, profiles: ['realtime', 'testing', 'full'] },
  { provider: LiveServiceProvider, profiles: ['realtime', 'testing', 'full'] },
 
  { provider: MiddlewareServiceProvider, profiles: ['http', 'api', 'realtime', 'testing', 'full'] },
  { provider: RouteServiceProvider, profiles: ['http', 'api', 'realtime', 'testing', 'full'] },
  { provider: MicroserviceServiceProvider, profiles: ['api', 'realtime', 'testing', 'full'] },
  { provider: HashServiceProvider, profiles: ['minimal', 'http', 'api', 'realtime', 'testing', 'full'] },
  { provider: CacheServiceProvider, profiles: ['http', 'api', 'realtime', 'testing', 'full'] },
  { provider: RNFSServiceProvider, profiles: ['http', 'api', 'realtime', 'testing', 'full'] },
  { provider: MailServiceProvider, profiles: ['http', 'api', 'realtime', 'testing', 'full'] },
  { provider: AccessServiceProvider, profiles: ['http', 'api', 'realtime', 'testing', 'full'] },
  { provider: SecurityServiceProvider, profiles: ['http', 'api', 'realtime', 'testing', 'full'] },
  { provider: TestServiceProvider, profiles: ['testing', 'full'] },
  { provider: FrontendStudioServiceProvider, profiles: ['minimal', 'http', 'api', 'realtime', 'testing', 'full'] },
  { provider: CodeHighlighterServiceProvider, profiles: ['minimal', 'http', 'api', 'realtime', 'testing', 'full'] },
  { provider: ConsoleServiceProvider, profiles: ['minimal', 'http', 'api', 'realtime', 'testing', 'full'] },
  { provider: SdspaServiceProvider, profiles: ['http', 'realtime', 'testing', 'full'] },
  { provider: PMServiceProvider, profiles: ['minimal', 'http', 'api', 'realtime', 'testing', 'full'] },
  { provider: MonitorServiceProvider, profiles: ['minimal', 'http', 'api', 'realtime', 'testing', 'full'] },
  { provider: PaymentServiceProvider, profiles: ['http', 'realtime', 'testing', 'full']  },
  { provider: PhoneServiceProvider, profiles: ['http', 'realtime', 'testing', 'full'] },
  { provider: UnifiedServerServiceProvider, profiles: ['http', 'api', 'realtime', 'testing', 'full'] },
  { provider: AxiosServiceProvider, profiles: ['http', 'api', 'realtime', 'testing', 'full'] },
  //{ provider: EditorServiceProvider, profiles: ['minimal', 'http', 'api', 'realtime', 'testing', 'full'] },
]);

export class Application {
  constructor(rootPath = process.cwd(), options = {}) {
    this.rootPath = path.resolve(rootPath || process.cwd());
    this.options = options || {};
    this.environment = options.environment || process.env.APP_ENV || process.env.NODE_ENV || 'development';
    this.applicationProfile = options.applicationProfile || process.env.RAWNODE_APP_PROFILE || 'full';
    this.logger = options.logger || console;

    this.state = APPLICATION_STATES.CREATED;
    this.isBooted = false;
    this.bootError = null;
    this._bootPromise = null;
    this._shutdownPromise = null;
    this._signalHandlers = new Map();
    this._consoleRuntime = null;

    const containerProfile = options.containerProfile
      || process.env.RAWNODE_CONTAINER_PROFILE
      || 'v1';

    this.container = new ServiceContainer(
      (key) => this._loadServiceKey(key),
      this.logger,
      {
        profile: containerProfile,
        ...(options.container || {}),
      },
    );

    Facade.setApplication(this);

    this.providerManager = new ServiceProviderManager(
      this.container,
      this.environment,
      options.verboseProviders || false,
      {
        rootPath: this.rootPath,
        applicationProfile: this.applicationProfile,
        profile: containerProfile,
        ...(options.providers || {}),
      },
    );

    this.bootstrapper = new Bootstrapper(
      this.container,
      this.providerManager,
      this.logger,
      options.bootstrap || {},
    );

    this._bindFoundationServices();
    this._registerCoreProviders();
  }

  _loadServiceKey(key) {
    if (typeof key !== 'string') return key;
    const pathLike = key.startsWith('./') || key.startsWith('../') || key.startsWith('/') || key.includes('src/');
    if (!pathLike) return key;

    try {
      return require(key);
    } catch (firstError) {
      try {
        return require(path.resolve(this.rootPath, key));
      } catch {
        throw firstError;
      }
    }
  }

  _bindFoundationServices() {
    this.container.instance('app', this);
    this.container.instance('application', this);
    this.container.instance('container', this.container);
    this.container.instance('provider.manager', this.providerManager);
    this.container.instance('bootstrapper', this.bootstrapper);

    this._configReal = null;
    this.config = this._createConfigProxy();
    this.container.instance('config', this.config);

    this.container.singleton('router', () => {
      const router = new Router();
      if (!router || typeof router.runRoute !== 'function') {
        throw new Error('[Container] Router binding is invalid: missing runRoute(). Check Router imports/exports.');
      }
      return router;
    });

    this.container.singleton('Kernel', (container) => new Kernel(this, container.resolve('router')));

    this.container.requestScope('request', () => {
      throw new Error("The 'request' service is only available during an active HTTP request.");
    });
    this.container.requestScope('response', () => {
      throw new Error("The 'response' service is only available during an active HTTP request.");
    });
  }

  _createConfigProxy() {
    const real = () => this._configReal;
    return {
      get: (key, fallback) => real()?.get ? real().get(key, fallback) : fallback,
      set: (key, value) => real()?.set ? real().set(key, value) : undefined,
      has: (key) => real()?.has ? real().has(key) : false,
      getNumber: (key, fallback) => real()?.getNumber ? real().getNumber(key, fallback) : fallback,
      getBoolean: (key, fallback) => real()?.getBoolean ? real().getBoolean(key, fallback) : fallback,
      getArray: (key, fallback) => real()?.getArray ? real().getArray(key, fallback) : fallback,
      getEnum: (key, allowed, fallback) => real()?.getEnum ? real().getEnum(key, allowed, fallback) : fallback,
      load: async (...args) => real()?.load ? await real().load(...args) : undefined,
      ready: async (...args) => real()?.ready ? await real().ready(...args) : real(),
      snapshot: () => real()?.snapshot ? real().snapshot() : {},
      toJSON: () => real()?.toJSON ? real().toJSON() : {},
    };
  }

  _registerCoreProviders() {
    for (const definition of CORE_PROVIDERS) {
      if (this.applicationProfile !== 'full' && !definition.profiles.includes(this.applicationProfile)) continue;
      this.register(definition.provider, { profiles: definition.profiles });
    }
  }

  /* ---------------------------------------------------------------------- */
  /* Container facade                                                        */
  /* ---------------------------------------------------------------------- */

  instance(key, value) { return this.container.instance(key, value); }
  bind(key, concrete, scope) { return this.container.bind(key, concrete, scope); }
  singleton(key, concrete) { return this.container.singleton(key, concrete); }
  transient(key, concrete) { return this.container.transient(key, concrete); }
  requestScope(key, concrete) { return this.container.requestScope(key, concrete); }
  scoped(key, concrete, scope = 'request') { return this.container.scoped(key, concrete, scope); }
  alias(alias, original) { return this.container.alias(alias, original); }
  tag(key, ...tags) { return this.container.tag(key, ...tags); }
  tagged(tag) { return this.container.tagged(tag); }
  resolve(key) { return this.container.resolve(key); }
  make(key) { return this.container.make(key); }
  resolveAsync(key, options = {}) { return this.container.resolveAsync(key, options); }
  makeAsync(key, options = {}) { return this.container.makeAsync(key, options); }
  tryResolve(key, fallback = null) { return this.container.tryResolve(key, fallback); }
  tryResolveAsync(key, fallback = null, options = {}) {
    return this.container.tryResolveAsync(key, fallback, options);
  }
  bound(key) { return this.container.bound(key); }
  call(...args) { return this.container.call(...args); }
  callAsync(...args) { return this.container.callAsync(...args); }
  service(key) { return this.container.service(key); }
  runInScope(name, callback, initial = null, options = {}) { return this.container.runInScope(name, callback, initial, options); }
  runInTenantScope(tenantId, callback, initial = null, options = {}) {
    return this.container.runInTenantScope(tenantId, callback, initial, options);
  }
  runInConnectionScope(connection, callback, initial = null, options = {}) {
    return this.container.runInConnectionScope(connection, callback, initial, options);
  }
  runInMessageScope(message, callback, initial = null, options = {}) {
    return this.container.runInMessageScope(message, callback, initial, options);
  }
  runInJobScope(job, callback, initial = null, options = {}) {
    return this.container.runInJobScope(job, callback, initial, options);
  }
  currentTenant() { return this.container.currentTenant(); }

  register(providerClass, metadata = {}) {
    this.providerManager.register({ provider: providerClass, ...metadata });
  }

  registerMany(providers = []) {
    for (const provider of providers) {
      if (typeof provider === 'function') this.register(provider);
      else this.providerManager.register(provider);
    }
    return this;
  }

  /* ---------------------------------------------------------------------- */
  /* Fluent module facades                                                   */
  /* ---------------------------------------------------------------------- */

  mongo() { return this.resolve('mongo'); }
  db(name = undefined) {
    const manager = this.mongo();
    return typeof manager?.db === 'function' ? manager.db(name) : manager;
  }
  redis(name = 'redis') { return this.resolve(name); }
  cache(name = 'cache') { return this.resolve(name); }
  auth(name = 'auth') { return this.resolve(name); }
  security(name = 'security') { return this.resolve(name); }
  events(name = 'events') { return this.resolve(name); }
  microservice() { return this.resolve('microservice'); }
  microservices() { return this.resolve('microservice'); }
  serviceClient(name, options = {}) { return this.resolve('microservice').client(name, options); }
  callService(service, operation, payload = null, options = {}) { return this.resolve('microservice').call(service, operation, payload, options); }
  workflow(name, input = {}, options = {}) { return this.resolve('microservice').workflow(name, input, options); }
  log(name = 'logger') { return this.resolve(name); }
  router() { return this.resolve('router'); }
  view(name = 'view') { return this.resolve(name); }
  mail(name = 'mailer') { return this.resolve(name); }
  storage() { return this.resolve('storage'); }
  disk(name = undefined) { return this.resolve('storage').disk(name); }
  fs() { return this.resolve('fs'); }
  configValue(key, fallback = undefined) { return this.resolve('config').get(key, fallback); }

  runInContext(callback) {
    if (typeof Facade.runWithApplication === 'function') {
      return Facade.runWithApplication(this, callback);
    }
    return callback();
  }

  async readiness(context = {}) {
    const registry = this.tryResolve('app.readiness', null);
    return registry ? await registry.ready({ app: this, ...context }) : this.health();
  }

  async liveness(context = {}) {
    const registry = this.tryResolve('app.readiness', null);
    return registry ? await registry.live({ app: this, ...context }) : this.health();
  }

  installSignalHandlers(options = {}) {
    const signals = Array.isArray(options.signals) && options.signals.length
      ? options.signals
      : ['SIGTERM', 'SIGINT'];

    for (const signal of signals) {
      if (this._signalHandlers.has(signal)) continue;
      const handler = async () => {
        try {
          await this.shutdown({
            scopeDrainTimeoutMs: options.timeoutMs ?? options.scopeDrainTimeoutMs,
            force: options.force === true,
            throwOnError: options.throwOnError !== false,
          });
          if (options.exit === true) process.exit(options.exitCode ?? 0);
        } catch (error) {
          this.logger?.error?.(`[Application] Graceful shutdown failed after ${signal}.`, error);
          process.exitCode = Number(options.failureExitCode ?? 1);
          if (options.exit === true) process.exit(process.exitCode);
        }
      };
      process.once(signal, handler);
      this._signalHandlers.set(signal, handler);
    }
    return this;
  }

  removeSignalHandlers() {
    for (const [signal, handler] of this._signalHandlers) {
      process.removeListener(signal, handler);
    }
    this._signalHandlers.clear();
    return this;
  }

  /* ---------------------------------------------------------------------- */
  /* Lifecycle                                                               */
  /* ---------------------------------------------------------------------- */

  consoleRuntime(options = {}) {
    if (!this._consoleRuntime) {
      this._consoleRuntime = new ConsoleProviderRuntime({
        application: this,
        suppressLifecycleOutput: options.suppressLifecycleOutput,
        discoverProviders: options.discoverProviders,
      });
    } else {
      this._consoleRuntime.setApplication(this).configure(options);
    }
    return this._consoleRuntime;
  }

  async prepareConsole(options = {}) {
    return await this.consoleRuntime(options).prepare({
      ...options,
      command: options.command || 'console',
      registrationOnly: true,
    });
  }

  async bootConsole(descriptor = null, options = {}) {
    if (descriptor && typeof descriptor === 'object' && !descriptor.meta && !descriptor.name && !descriptor.boot) {
      options = descriptor;
      descriptor = options.descriptor || null;
    }
    return await this.consoleRuntime(options).boot(descriptor, options);
  }

  async bootProfile(profile = 'application', options = {}) {
    const normalized = typeof profile === 'object' ? profile : { boot: profile, name: options.command || 'application' };
    const invocation = currentInvocationContext(this);
    if (options.console === true || invocation?.kind === 'console') {
      return await this.bootConsole(normalized, options);
    }
    return await this.boot({ ...options, profile: normalized.boot || profile });
  }

  async boot(options = {}) {
    const invocation = currentInvocationContext(this);
    if (invocation?.kind === 'console' && options.nativeApplicationBoot !== true) {
      return await this.bootConsole(options.descriptor || {
        name: options.command || invocation.command || 'console',
        boot: options.profile || invocation.profile || 'application',
        requires: options.requires || [],
        optional: options.optional || [],
        providers: options.providers || [],
      }, options);
    }
    if (this.isBooted) return this;
    if (this._bootPromise) return await this._bootPromise;

    this.state = APPLICATION_STATES.DISCOVERING;
    this.bootError = null;

    this._bootPromise = this.runInContext(async () => {
      try {
        const providerManifest = options.providerManifest ?? this.options.providerManifest ?? null;
        if (providerManifest) {
          await this.providerManager.loadManifest(providerManifest, {
            rootPath: this.rootPath,
            ...(this.options.manifest || {}),
            ...(options.manifest || {}),
          });
        } else if (options.discoverProviders ?? this.options.discoverProviders ?? true) {
          await this.providerManager.autoDiscoverProviders(
            options.providerDirectory || this.options.providerDirectory || 'app/Providers',
            {
              rootPath: this.rootPath,
              ...(this.options.discovery || {}),
              ...(options.discovery || {}),
            },
          );
        }

        this.state = APPLICATION_STATES.REGISTERING;
        await this.bootstrapper.boot({
          validateContainer: options.validateContainer ?? this.options.validateContainer,
          compileContainer: options.compileContainer ?? this.options.compileContainer,
          freezeContainer: options.freezeContainer ?? this.options.freezeContainer,
          ...(options.bootstrap || {}),
        });

        this.state = APPLICATION_STATES.READY;
        this.isBooted = true;
        return this;
      } catch (error) {
        this.state = APPLICATION_STATES.FAILED;
        this.bootError = error;
        this._bootPromise = null;
        throw error;
      }
    });

    return await this._bootPromise;
  }

  async ready(options = {}) {
    return await this.boot(options);
  }

  async shutdown(options = {}) {
    const invocation = currentInvocationContext(this);
    if (invocation?.kind === 'console' && this._consoleRuntime && options.nativeApplicationShutdown !== true) {
      return await this._consoleRuntime.shutdown(options);
    }
    if (this.state === APPLICATION_STATES.STOPPED) return;
    if (this._shutdownPromise) return await this._shutdownPromise;

    this.state = APPLICATION_STATES.STOPPING;
    this._shutdownPromise = this.runInContext(async () => {
      try {
        await this.bootstrapper.shutdown(options);
        if (options.keepProviderManagerOpen !== true) this.providerManager.close?.();
        this.removeSignalHandlers();
        this.state = APPLICATION_STATES.STOPPED;
        this.isBooted = false;
        Facade.clearApplication?.(this);
      } catch (error) {
        this.state = APPLICATION_STATES.FAILED;
        throw error;
      } finally {
        this._shutdownPromise = null;
      }
    });

    return await this._shutdownPromise;
  }

  async close(options = {}) { return await this.shutdown(options); }

  health() {
    return {
      ok: this.state === APPLICATION_STATES.READY,
      state: this.state,
      environment: this.environment,
      applicationProfile: this.applicationProfile,
      container: this.container.health(),
      providers: this.providerManager.snapshot(),
      bootstrapper: this.bootstrapper.snapshot(),
      error: this.bootError?.message || null,
    };
  }
}

export { CORE_PROVIDERS };
export default Application;
