'use strict';

import { CommandUnavailableError } from '../errors/ConsoleError.js';

const ORDER = Object.freeze(['none', 'environment', 'config', 'application', 'full']);

/**
 * Resolves and applies the smallest boot profile declared by a command.
 * Applications may expose bootConsole(), bootProfile(), or boot(); RawNode
 * Console degrades safely to the ordinary application boot contract.
 */
export class BootProfileResolver {
  constructor(options = {}) {
    this.application = options.application || options.app || null;
    this.createApplication = options.createApplication || null;
    this.defaultProfile = normalize(options.defaultProfile || 'application');
    this.profiles = new Map(Object.entries(options.profiles || {}));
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
    if (profile === 'none' || this.booted.has(profile) || app?.isBooted === true) return app;
    const requirements = this.requirementsFor(descriptor);

    if (typeof app.bootConsole === 'function') {
      await app.bootConsole({ ...requirements, signal: options.signal, command: descriptor?.meta?.name || descriptor?.name });
    } else if (typeof app.bootProfile === 'function') {
      await app.bootProfile(profile, { ...requirements, signal: options.signal });
    } else if (typeof app.boot === 'function') {
      await app.boot({ console: true, ...requirements, signal: options.signal });
    }

    // Mark all weaker profiles as available after a stronger boot.
    const index = ORDER.indexOf(profile);
    for (let cursor = 0; cursor <= index; cursor++) this.booted.add(ORDER[cursor]);
    return app;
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
    await runtime.boot(context?.descriptor, {
      signal: context?.signal,
      command: context?.command,
    });
    return await next();
  };
}
