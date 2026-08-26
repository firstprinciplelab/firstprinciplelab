'use strict';

import { installHttpStudio } from '../../http/studio/index.js';

function safeResolve(app, key, fallback = null) {
  try {
    const value = app?.resolve?.(key);
    return value === undefined ? fallback : value;
  } catch {
    return fallback;
  }
}

export class HttpStudioServiceProvider {
  static providerId = 'rawnode.http.studio';
  static version = '1.0.0';
  static priority = 12;
  static dependencies = Object.freeze(['app']);
  static optionalDependsOn = Object.freeze([
    'HttpServiceProvider',
    'RouteServiceProvider',
  ]);
  static after = HttpStudioServiceProvider.optionalDependsOn;
  static before = Object.freeze([
    'HttpServerServiceProvider',
    'UnifiedServerServiceProvider',
  ]);
  static provides = Object.freeze([
    'http.studio',
    'http.studio.manager',
    'http.studio.registry',
    'http.studio.contracts',
    'http.studio.manifest',
    'http.studio.clientManifest',
    'http.studio.openapi',
    'http.studio.simulation',
    'http.studio.releaseGate',
  ]);

  constructor(app) {
    this.app = app;
    this.manager = null;
    this.commands = [];
  }

  register() {
    this.manager = installHttpStudio(this.app, {
      provider: this,
      transportPassive: true,
      resolveRouter: () => safeResolve(this.app, 'router'),
      resolveRouteManager: () => safeResolve(this.app, 'routes.manager'),
      resolveHttpSettings: () => (
        safeResolve(this.app, 'http.settings')
        || safeResolve(this.app, 'http.config')
        || {}
      ),
    });
    return this;
  }

  async boot(context = {}) {
    await this.manager?.boot?.({
      ...context,
      startTransports: false,
      startBackground: false,
      allowListener: false,
      allowServerCreate: false,
      allowTransportStart: false,
      allowTransportAutoStart: false,
      allowBackgroundAutoStart: false,
    });
    return this;
  }

  async teardown() {
    await this.manager?.close?.();
    return this;
  }
}

export default HttpStudioServiceProvider;
