'use strict';

// src/console/commands/LiveHealthCommand.js

import { Command } from '../Command.js';
import { parseFlags, flagOn, resolveLive, summarizeHealth } from './LiveCommandSupport.js';

export class LiveHealthCommand extends Command {
  signature = 'live:health';
  description = 'Print RawNode Live health state.';

  async handle() {
    const flags = parseFlags();
    const live = await resolveLive(this.app);
    const health = summarizeHealth(typeof live.health === 'function' ? live.health() : {});
    if (flagOn(flags, 'json')) return health;

    this.section('RawNode Live Health');
    this.line(`Status: ${health.ok ? this.green('OK') : this.red('FAIL')}`);
    this.line(`Env: ${health.env}`);
    this.line(`Secret configured: ${health.secretConfigured ? 'yes' : 'no'}`);
    this.line(`Components: ${health.components}`);
    this.line(`Rooms: ${health.rooms}`);
    if (!health.ok) process.exitCode = 1;
    return health;
  }
}

export default LiveHealthCommand;
