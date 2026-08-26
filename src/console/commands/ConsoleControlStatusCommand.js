'use strict';

import { Command } from '../Command.js';

export class ConsoleControlStatusCommand extends Command {
  constructor(app) {
    super(app);
    this.signature = 'console:control:status';
    this.description = 'Inspect the remote console control-plane safety posture without exposing credentials.';
  }

  async handle() {
    const control = this.app.resolve('console.control-plane');
    const data = {
      ok: true,
      enabled: control.enabled,
      closed: control.closed,
      active: control.active,
      maxActive: control.maxActive,
      maxArgs: control.maxArgs,
      maxBytes: control.maxBytes,
      maxOutputBytes: control.maxOutputBytes,
      rateLimit: control.rate.limit,
      rateWindowMs: control.rate.windowMs,
      requireNonce: control.requireNonce,
      replayWindowMs: control.replayWindowMs,
      allowPatterns: control.allow.length,
      denyPatterns: control.deny.length,
    };
    if (!this.io()?.machine) this.table([
      ['Setting', 'Value'],
      ...Object.entries(data).filter(([key]) => key !== 'ok').map(([key, value]) => [key, String(value)]),
    ]);
    return data;
  }
}
export default ConsoleControlStatusCommand;
