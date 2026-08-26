'use strict';
import { BaseHashCommand } from './BaseHashCommand.js';
import { HashCalibrator } from '../operations/HashCalibrator.js';
export class HashCalibrateCommand extends BaseHashCommand {
  constructor(appOrManager = null) { super(appOrManager); this.signature = 'hash:calibrate {--algorithm=scrypt} {--target=250} {--samples=2} {--json}'; this.description = 'Calibrate password cost against this host without mutating application policy.'; }
  async handle(_args = [], options = {}) { const report = await new HashCalibrator(this.resolveManager()).calibrate(options); this.write(report, options); return 0; }
}
export default HashCalibrateCommand;
