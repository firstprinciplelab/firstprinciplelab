'use strict';
import { readFile } from 'node:fs/promises';
import { BaseHashCommand } from './BaseHashCommand.js';
import { HashMigrationPlanner } from '../operations/HashMigrationPlanner.js';
export class HashMigrationPlanCommand extends BaseHashCommand {
  constructor(appOrManager = null) { super(appOrManager); this.signature = 'hash:migrate-plan {record?*} {--file=} {--profile=} {--json}'; this.description = 'Inventory password formats and estimate safe login-time upgrade work.'; }
  async handle(args = [], options = {}) {
    const records = [...normalizeArgs(args)];
    if (options.file) records.push(...await loadRecords(options.file));
    if (records.length === 0) throw new Error('hash:migrate-plan requires records or --file');
    const report = new HashMigrationPlanner(this.resolveManager()).plan(records, { profile: options.profile });
    this.write(report, options);
    return report.invalid > 0 ? 2 : 0;
  }
}
function normalizeArgs(args) { if (Array.isArray(args)) return args; if (Array.isArray(args?.record)) return args.record; if (args?.record) return [args.record]; return []; }
async function loadRecords(filePath) { const raw = await readFile(String(filePath), 'utf8'); try { const parsed = JSON.parse(raw); if (Array.isArray(parsed)) return parsed.map((entry) => typeof entry === 'string' ? entry : entry?.hash).filter(Boolean); } catch {} return raw.split(/\r?\n/).map((line) => line.trim()).filter(Boolean); }
export default HashMigrationPlanCommand;
