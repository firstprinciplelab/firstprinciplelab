'use strict';

import process from 'node:process';
import { Command } from '../Command.js';

export class AboutCommand extends Command {
  signature = 'about';
  description = 'Display RawNode application, runtime, environment, and console information.';

  async handle() {
    const configuration = this.app?.resolve?.('console.configuration') || this.app?.resolve?.('console.config');
    const manager = this.app?.resolve?.('console.manager');
    const health = manager?.health?.() || null;
    const data = {
      application: {
        name: configuration?.get?.('metadata.appName', process.env.APP_NAME || 'RawNode'),
        version: configuration?.get?.('metadata.appVersion', process.env.APP_VERSION || '1.0.0'),
        environment: configuration?.get?.('env', process.env.APP_ENV || process.env.NODE_ENV || 'development'),
      },
      runtime: {
        node: process.version,
        platform: process.platform,
        architecture: process.arch,
        pid: process.pid,
        uptimeSeconds: Math.floor(process.uptime()),
      },
      console: {
        profile: configuration?.get?.('profile', 'compat'),
        commandCount: health?.commandCount ?? manager?.registry?.size ?? null,
        registryState: health?.registry?.state || manager?.registry?.state || null,
        manifest: health?.manifest || null,
      },
    };
    if (!this._jsonMode) {
      this.section('RawNode');
      this.table([
        ['Property', 'Value'],
        ['Application', `${data.application.name} ${data.application.version}`],
        ['Environment', data.application.environment],
        ['Node.js', data.runtime.node],
        ['Platform', `${data.runtime.platform} ${data.runtime.architecture}`],
        ['Console profile', data.console.profile],
        ['Commands', data.console.commandCount ?? 'unknown'],
        ['Registry', data.console.registryState ?? 'unknown'],
      ]);
    }
    return data;
  }
}

export default AboutCommand;
