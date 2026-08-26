'use strict';
import { BaseHashCommand } from './BaseHashCommand.js';
export class HashInspectCommand extends BaseHashCommand {
  constructor(appOrManager = null) { super(appOrManager); this.signature = 'hash:inspect {record} {--json}'; this.description = 'Inspect PHC or legacy password-hash metadata without exposing derived bytes.'; }
  async handle(args = [], options = {}) { const record = args?.record || args?.[0]; if (!record) throw new Error('hash:inspect requires a password-hash record'); this.write(this.resolveManager().inspect(record, { universal: true }), options); return 0; }
}
export default HashInspectCommand;
