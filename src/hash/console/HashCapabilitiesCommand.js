'use strict';
import { BaseHashCommand } from './BaseHashCommand.js';
export class HashCapabilitiesCommand extends BaseHashCommand {
  constructor(appOrManager = null) { super(appOrManager); this.signature = 'hash:capabilities {--json}'; this.description = 'Report available password, digest, HMAC, worker, FIPS, and runtime capabilities.'; }
  async handle(_args = [], options = {}) { this.write(this.resolveManager().capabilities(), options); return 0; }
}
export default HashCapabilitiesCommand;
