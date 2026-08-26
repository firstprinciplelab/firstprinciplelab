'use strict';
const path = require('node:path');
const fs = require('node:fs/promises');
const { BaseReporter } = require('../base');

class JSONReporter extends BaseReporter {
  constructor({ outDir }) { super(); this.outDir = outDir; this.files = []; }
  onFileResult(r) { this.files.push(r); }
  async onRunComplete(sum) {
    const out = { summary: sum, files: this.files };
    await fs.mkdir(this.outDir, { recursive: true });
    await fs.writeFile(path.join(this.outDir, 'report.json'), JSON.stringify(out, null, 2), 'utf8');
  }
}
module.exports = { JSONReporter };
