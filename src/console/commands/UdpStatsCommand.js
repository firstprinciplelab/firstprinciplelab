'use strict';

// src/console/commands/UdpStatsCommand.js

import { Command } from '../Command.js';
import {
  flagOn,
  legacyServerArgument,
  normalizeServer,
  requireUdpManager,
  writeCommandValue,
} from './_UdpCommandSupport.js';

export class UdpStatsCommand extends Command {
  signature = 'udp:stats {server?} {--prometheus}';
  description = 'Print RawNode UDP live transport, router, session, and client metrics.';

  constructor(appOrManager = null) {
    const managerLike = appOrManager
      && typeof appOrManager.metrics === 'function'
      && typeof appOrManager.resolve !== 'function';

    super(managerLike ? null : appOrManager);
    this.manager = managerLike ? appOrManager : null;
  }

  async handle(legacyArgs = undefined, output = null) {
    const legacyInvocation = arguments.length > 0;
    const manager = requireUdpManager(this.app, this.manager);
    const legacyPrometheus = !!(
      legacyArgs
      && typeof legacyArgs === 'object'
      && (legacyArgs.prometheus || legacyArgs['--prometheus'])
    );
    const prometheus = legacyPrometheus || flagOn(this, 'prometheus', 'prom');

    if (prometheus) {
      const text = await manager.prometheus();
      writeCommandValue(this, String(text ?? ''), output);
      return legacyInvocation ? 0 : String(text ?? '');
    }

    const server = legacyInvocation
      ? legacyServerArgument(legacyArgs)
      : normalizeServer(this.argument('server') ?? this.argument('server?'));
    const result = server
      ? await manager.serverSnapshot(server)
      : await manager.metrics();

    writeCommandValue(this, result, output);
    return legacyInvocation ? 0 : result;
  }
}

export default UdpStatsCommand;
