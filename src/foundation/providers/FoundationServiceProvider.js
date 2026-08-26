'use strict';

import { ReadinessRegistry } from '../diagnostics/ReadinessRegistry.js';
import { FOUNDATION_COMMANDS } from '../console/FoundationCommands.js';

export class FoundationServiceProvider {
  static dependencies = ['app'];
  static providerId = 'rawnode.foundation.enterprise';
  static priority = -100;

  constructor(app) {
    this.app = app;
  }

  register() {
    const app = this.app;
    app.instance('container.inspector', app.container.inspector);
    app.instance('container.metrics', app.container.metrics);
    app.singleton('app.readiness', () => new ReadinessRegistry());

    for (const CommandClass of FOUNDATION_COMMANDS) {
      const instance = new CommandClass(app);
      const commandName = instance.signature.split(/\s+/)[0].replace(/:/g, '.');
      const binding = `command.${commandName}`;
      app.instance(binding, instance);
      app.tag(binding, 'console.command');
    }
  }

  boot() {
    const readiness = this.app.resolve('app.readiness');
    readiness.register('container', () => this.app.container.health(), {
      critical: true,
      tags: ['liveness', 'readiness'],
    });
    readiness.register('providers', () => {
      const providers = this.app.providerManager.snapshot();
      const failed = providers.providers.filter((provider) => provider.state === 'failed');
      return { ok: failed.length === 0, failed };
    }, {
      critical: true,
      tags: ['readiness'],
    });
  }
}

export default FoundationServiceProvider;
