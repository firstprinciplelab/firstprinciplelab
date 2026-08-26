'use strict';
import { BaseHashCommand } from './BaseHashCommand.js';
import { HashBenchmarker } from '../operations/HashBenchmarker.js';
export class HashBenchmarkCommand extends BaseHashCommand {
  constructor(appOrManager = null) { super(appOrManager); this.signature = 'hash:bench {--iterations=10000} {--password-runs=1} {--json}'; this.description = 'Benchmark digest, HMAC, KDF, scheduler, workers, and event-loop delay.'; }
  async handle(_args = [], options = {}) { const report = await new HashBenchmarker(this.resolveManager()).run({ ...options, passwordRuns: options.passwordRuns ?? options['password-runs'] }); this.write(report, options); return 0; }
}
export default HashBenchmarkCommand;
