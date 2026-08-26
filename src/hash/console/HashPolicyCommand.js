'use strict';
import { BaseHashCommand } from './BaseHashCommand.js';
export class HashPolicyCommand extends BaseHashCommand {
  constructor(appOrManager = null) { super(appOrManager); this.signature = 'hash:policy {--profile=} {--json}'; this.description = 'Print the effective, secret-free password hashing policy.'; }
  async handle(_args = [], options = {}) { this.write(this.resolveManager().resolvePolicy(options.profile).toJSON(), options); return 0; }
}
export default HashPolicyCommand;
