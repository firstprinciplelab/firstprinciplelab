'use strict';
import { resolveService, write } from './support.js';

export class SdspaStatusCommand {
  constructor(app = null) { this.app = app; }
  static signature = 'sdspa:status {--json : Emit JSON}';
  static command = 'sdspa:status';
  static description = 'Display SDSPA manager status, counters, and build identity.';
  signature = SdspaStatusCommand.signature;
  description = SdspaStatusCommand.description;

  async handle() {
    const manager = resolveService(this, 'sdspa.manager');
    const metrics = resolveService(this, 'sdspa.metrics');
    write(this, { manager: manager?.snapshot?.() || null, metrics: metrics?.snapshot?.() || null });
    return manager ? 0 : 1;
  }
}
export default SdspaStatusCommand;
