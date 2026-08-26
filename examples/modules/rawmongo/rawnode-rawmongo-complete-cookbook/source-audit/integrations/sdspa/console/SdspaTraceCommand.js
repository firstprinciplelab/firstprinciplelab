'use strict';
import { option, resolveService, write } from './support.js';

export class SdspaTraceCommand {
  constructor(app = null) { this.app = app; }
  static signature = 'sdspa:trace {--limit=20 : Number of records} {--clear : Clear history} {--json : Emit JSON}';
  static command = 'sdspa:trace';
  static description = 'Inspect or clear bounded SDSPA server trace history.';
  signature = SdspaTraceCommand.signature;
  description = SdspaTraceCommand.description;

  async handle() {
    const trace = resolveService(this, 'sdspa.trace');
    if (!trace) { write(this, { error: 'SDSPA trace service is unavailable.' }); return 1; }
    if (option(this, 'clear', false)) { write(this, { cleared: trace.clear() }); return 0; }
    write(this, trace.list(Number(option(this, 'limit', 20)) || 20));
    return 0;
  }
}
export default SdspaTraceCommand;
