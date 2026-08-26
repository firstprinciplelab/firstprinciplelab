'use strict';

import { CommandUnavailableError } from '../errors/ConsoleError.js';
import { ConsoleProviderRuntime } from './ConsoleProviderRuntime.js';
import {
  currentConsoleBootIntent,
  runWithConsoleBootIntent,
} from './ConsoleBootContext.js';

const ORDER = Object.freeze(['none', 'registration', 'environment', 'config', 'application', 'full']);

export class BootProfileResolver {
  constructor(options = {}) {
    this.application = options.application || options.app || null;
    this.createApplication = options.createApplication || null;
    this.defaultProfile = normalize(options.defaultProfile || 'application');
    // Network listeners are always an explicit handoff. Background work is
    // independently controlled by command policy, so `serve` may initialize
    // process handlers/telemetry while finite commands remain background-free.
    this.suppressTransportAutoStart = options.suppressTransportAutoStart !== false;
    this.suppressBackgroundAutoStart = options.suppressBackgroundAutoStart === true;
    this.runtime = options.runtime || options.providerRuntime || (this.application ? new ConsoleProviderRuntime({
      application: this.application,
      suppressLifecycleOutput: options.suppressLifecycleOutput,
      discoverProviders: options.discoverProviders,
    }) : null);
    this._applicationPromise = null;
  }

  setApplication(app) {
    this.application = app;
    if (!this.runtime) this.runtime = new ConsoleProviderRuntime({ application: app });
    else this.runtime.setApplication(app);
    return this;
  }

  profileFor(descriptor = null) {
    return normalize(descriptor?.meta?.boot || descriptor?.boot || this.defaultProfile);
  }

  requirementsFor(descriptor = null) {
    const meta = descriptor?.meta || descriptor || {};
    return Object.freeze({
      profile: this.profileFor(descriptor),
      requires: Object.freeze([...(meta.requires || [])]),
      optional: Object.freeze([...(meta.optional || [])]),
      providers: Object.freeze([...(meta.providers || [])]),
    });
  }

  // intentFor(descriptor = null, options = {}) {
  //   const meta = descriptor?.meta || descriptor || {};
  //   return Object.freeze({
  //     kind: 'console', runtime: 'console',
  //     command: String(options.command || meta.name || 'console').toLowerCase(),
  //     profile: this.profileFor(descriptor),
  //     processMode: options.processMode || meta.processMode || 'finite',
  //     allowTransportStart: (options.allowTransportStart ?? meta.allowTransportStart) === true,
  //     allowTransportAutoStart: (options.allowTransportAutoStart ?? meta.allowTransportAutoStart) === true
  //       && this.suppressTransportAutoStart === false,
  //     allowBackgroundStart: (options.allowBackgroundStart ?? meta.allowBackgroundStart) === true,
  //     allowBackgroundAutoStart: (options.allowBackgroundAutoStart ?? meta.allowBackgroundAutoStart) === true
  //       && this.suppressBackgroundAutoStart === false,
  //     correlationId: options.correlationId || null,
  //     tenant: options.tenant || null,
  //     metadata: Object.freeze({ source: 'rawnode.console', ...(meta.metadata || {}), ...(options.metadata || {}) }),
  //   });
  // }

    intentFor(descriptor = null, options = {}) {
    const meta = descriptor?.meta || descriptor || {};
    const command = String(options.command || meta.name || 'console').toLowerCase();
    const processMode = String(options.processMode || meta.processMode || 'finite').toLowerCase();
    const allowBackgroundStart = (options.allowBackgroundStart ?? meta.allowBackgroundStart) === true;
    const requestedBackgroundAutoStart = (
      options.allowBackgroundAutoStart ?? meta.allowBackgroundAutoStart
    ) === true;

    // Global suppression blocks implicit provider background work, but it must
    // not revoke ownership already granted to an explicit long-running command.
    // This keeps finite commands background-free while allowing `serve` (and a
    // future command with the same explicit contract) to initialize workers,
    // subscriptions, and realtime bridges during its full application boot.
    const explicitBackgroundOwner = processMode === 'long-running'
      && allowBackgroundStart
      && requestedBackgroundAutoStart;

    return Object.freeze({
      kind: 'console', runtime: 'console',
      command,
      profile: this.profileFor(descriptor),
      processMode,
      allowTransportStart: (options.allowTransportStart ?? meta.allowTransportStart) === true,
      allowTransportAutoStart: (options.allowTransportAutoStart ?? meta.allowTransportAutoStart) === true
        && this.suppressTransportAutoStart === false,
      allowBackgroundStart,
      allowBackgroundAutoStart: requestedBackgroundAutoStart
        && (this.suppressBackgroundAutoStart === false || explicitBackgroundOwner),
      correlationId: options.correlationId || null,
      tenant: options.tenant || null,
      metadata: Object.freeze({ source: 'rawnode.console', ...(meta.metadata || {}), ...(options.metadata || {}) }),
    });
  }

  async applicationInstance(options = {}) {
    if (this.application) return this.application;
    if (this._applicationPromise) return await this._applicationPromise;
    if (typeof this.createApplication !== 'function') {
      throw new CommandUnavailableError(options.command || 'console', {
        cause: 'No RawNode application instance or application factory was supplied.',
      });
    }
    this._applicationPromise = Promise.resolve(this.createApplication(options)).then((app) => {
      if (!app) throw new TypeError('RawNode application factory returned no application.');
      this.setApplication(app);
      return app;
    }).finally(() => { this._applicationPromise = null; });
    return await this._applicationPromise;
  }

  async prepare(options = {}) {
    const app = await this.applicationInstance(options);
    if (!this.runtime) this.setApplication(app);
    await this.runtime.prepare(options);
    return app;
  }

  async boot(descriptor = null, options = {}) {
    const app = await this.applicationInstance({ ...options, profile: this.profileFor(descriptor) });
    const perform = async () => {
      await this.prepare({
        ...options,
        command: descriptor?.meta?.name || descriptor?.name || options.command || 'console',
      });
      return await this.runtime.boot(descriptor, {
        ...this.requirementsFor(descriptor),
        ...options,
        command: descriptor?.meta?.name || descriptor?.name || options.command,
      });
    };
    return currentConsoleBootIntent(app)
      ? await perform()
      : await runWithConsoleBootIntent(this.intentFor(descriptor, options), perform);
  }

  async run(descriptor = null, options = {}, callback = null) {
    if (typeof callback !== 'function') throw new TypeError('BootProfileResolver.run() requires a callback.');
    const app = await this.applicationInstance({ ...options, profile: this.profileFor(descriptor) });
    const execute = async () => {
      await this.boot(descriptor, options);
      return await callback(app);
    };
    return currentConsoleBootIntent(app)
      ? await execute()
      : await runWithConsoleBootIntent(this.intentFor(descriptor, options), execute);
  }

  async shutdown(options = {}) {
    if (this.runtime) await this.runtime.shutdown(options);
  }

  snapshot() {
    return Object.freeze({ application: !!this.application, runtime: this.runtime?.snapshot?.() || null });
  }
}

function normalize(value) {
  const profile = String(value || 'application').trim().toLowerCase();
  return ORDER.includes(profile) ? profile : 'application';
}

export default BootProfileResolver;

export function bootProfileMiddleware(resolver = null) {
  return async (context, next) => {
    const runtime = resolver || new BootProfileResolver({ app: context?.app || context?.application });
    context?.throwIfAborted?.();
    return await runtime.run(context?.descriptor, {
      signal: context?.signal,
      command: context?.command,
      correlationId: context?.correlationId,
      tenant: context?.tenant,
      metadata: context?.metadata,
    }, next);
  };
}
