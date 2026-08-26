'use strict';

// src/console/commands/UdpDoctorCommand.js

import { Command } from '../Command.js';
import {
  legacyServerArgument,
  normalizeServer,
  requireUdpManager,
  writeCommandValue,
} from './_UdpCommandSupport.js';

export class UdpDoctorCommand extends Command {
  signature = 'udp:doctor {server?} {--json}';
  description = 'Inspect RawNode UDP configuration, security, sockets, sessions, metrics, and cluster ownership.';

  constructor(appOrManager = null) {
    const managerLike = appOrManager
      && typeof appOrManager.inspect === 'function'
      && typeof appOrManager.resolve !== 'function';

    super(managerLike ? null : appOrManager);
    this.manager = managerLike ? appOrManager : null;
  }

  async handle(legacyArgs = undefined, output = null) {
    const legacyInvocation = arguments.length > 0;
    const manager = requireUdpManager(this.app, this.manager);
    const server = legacyInvocation
      ? legacyServerArgument(legacyArgs)
      : normalizeServer(this.argument('server') ?? this.argument('server?'));

    const result = await manager.inspect({
      server,
      requireListening: false,
    });

    writeCommandValue(this, result, output);

    if (result?.health?.ok === false) process.exitCode = 1;
    return legacyInvocation ? (result?.health?.ok === false ? 1 : 0) : result;
  }
}

export default UdpDoctorCommand;
