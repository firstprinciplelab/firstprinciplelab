'use strict';
import { BaseHashCommand } from './BaseHashCommand.js';
export class HashSelfTestCommand extends BaseHashCommand {
  constructor(appOrManager = null) { super(appOrManager); this.signature = 'hash:self-test {--json}'; this.description = 'Run digest, HMAC, and KDF known-answer self-tests.'; }
  async handle(_args = [], options = {}) { const report = await this.resolveManager().healthService.selfTest(); this.write(report, options); return report.ok ? 0 : 2; }
}
export default HashSelfTestCommand;
