'use strict';

import { CommandUnavailableError } from '../errors/ConsoleError.js';
import {
  currentConsoleBootIntent,
  runWithConsoleBootIntent,
} from './ConsoleBootContext.js';

const ORDER = Object.freeze(['none', 'environment', 'config', 'application', 'full']);

/**
 * Resolves and applies the smallest boot profile declared by a command.
 *
 * Console boot is invocation-scoped. Implicit transport auto-start is denied by
 * default while a console command is running; an explicit command such as
 * `serve` remains free to call the server manager's start()/listen() API.
 */
export class BootProfileResolver {
  constructor(options = {}) {
    this.application = options.application || options.app || null;
    this.createApplication = options.createApplication || null;
    this.defaultProfile = normalize(options.defaultProfile || 'application');
    this.profiles = new Map(Object.entries(options.profiles || {}));
    this.suppressTransportAutoStart = options.suppressTransportAutoStart !== false;
    this.booted = new Set();
    this._applicationPromise = null;
  }

  profileFor(descriptor = null) {
    const requested = descriptor?.meta?.boot || descriptor?.boot || this.defaultProfile;
    return normalize(requested);
  }

  requirementsFor(descriptor = null) {
    return Object.freeze({
      profile: this.profileFor(descriptor),
      requires: Object.freeze([...(descriptor?.meta?.requires || descriptor?.requires || [])]),
      optional: Object.freeze([...(descriptor?.meta?.optional || descriptor?.optional || [])]),
    });
  }

  intentFor(descriptor = null, options = {}) {
    const meta = descriptor?.meta || descriptor || {};
    const explicitlyAllowed = options.allowTransportStart
      ?? meta.allowTransportAutoStart
      ?? meta.metadata?.allowTransportAutoStart;
    return Object.freeze({
      command: options.command || meta.name || 'console',
      profile: this.profileFor(descriptor),
      allowTransportStart: explicitlyAllowed === true
        || (explicitlyAllowed == null && this.suppressTransportAutoStart === false),
      correlationId: options.correlationId || null,
      tenant: options.tenant || null,
      metadata: {
        source: 'rawnode.console',
        ...(options.metadata || {}),
      },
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
      this.application = app;
      return app;
    }).finally(() => { this._applicationPromise = null; });
    return await this._applicationPromise;
  }

  async boot(descriptor = null, options = {}) {
    const profile = this.profileFor(descriptor);
    const app = await this.applicationInstance({ ...options, profile });
    const perform = async () => {
      if (profile === 'none' || this.booted.has(profile) || app?.isBooted === true) return app;
      const requirements = this.requirementsFor(descriptor);
      const intent = currentConsoleBootIntent(app) || this.intentFor(descriptor, options);
      const command = descriptor?.meta?.name || descriptor?.name || options.command;
      const bootOptions = {
        ...requirements,
        signal: options.signal,
        command,
        console: true,
        startTransports: intent.allowTransportStart === true,
      };

      if (typeof app.bootConsole === 'function') {
        await app.bootConsole(bootOptions);
      } else if (typeof app.bootProfile === 'function') {
        await app.bootProfile(profile, bootOptions);
      } else if (typeof app.boot === 'function') {
        await app.boot(bootOptions);
      }

      // Mark all weaker profiles as available after a stronger boot.
      const index = ORDER.indexOf(profile);
      for (let cursor = 0; cursor <= index; cursor++) this.booted.add(ORDER[cursor]);
      return app;
    };

    if (currentConsoleBootIntent(app)) return await perform();
    return await runWithConsoleBootIntent(this.intentFor(descriptor, options), perform);
  }

  /** Keep the console intent active for boot and the complete command body. */
  async run(descriptor = null, options = {}, callback = null) {
    if (typeof callback !== 'function') throw new TypeError('BootProfileResolver.run() requires a callback.');
    const app = await this.applicationInstance({
      ...options,
      profile: this.profileFor(descriptor),
    });
    const execute = async () => {
      await this.boot(descriptor, options);
      return await callback(app);
    };
    if (currentConsoleBootIntent(app)) return await execute();
    return await runWithConsoleBootIntent(this.intentFor(descriptor, options), execute);
  }

  async shutdown(options = {}) {
    const app = this.application;
    if (!app) return;
    if (typeof app.shutdown === 'function') await app.shutdown(options);
    else if (typeof app.close === 'function') await app.close(options);
    this.booted.clear();
  }
}

function normalize(value) {
  const profile = String(value || 'application').trim().toLowerCase();
  return ORDER.includes(profile) ? profile : 'application';
}

export default BootProfileResolver;

/** Command-pipeline adapter for the capability-aware boot resolver. */
export function bootProfileMiddleware(resolver = null) {
  return async (context, next) => {
    const runtime = resolver || new BootProfileResolver({ app: context?.app || context?.application });
    context?.throwIfAborted?.();
    const options = {
      signal: context?.signal,
      command: context?.command,
      correlationId: context?.correlationId,
      tenant: context?.tenant,
      metadata: context?.metadata,
    };
    if (typeof runtime.run === 'function') {
      return await runtime.run(context?.descriptor, options, next);
    }
    await runtime.boot(context?.descriptor, options);
    return await next();
  };
}
