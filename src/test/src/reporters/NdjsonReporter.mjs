'use strict';
import path from 'node:path';
import { mkdir, open } from 'node:fs/promises';
import { BaseReporter } from './BaseReporter.mjs';
export class NdjsonReporter extends BaseReporter {
  constructor(options = {}) { super(options); this.file = path.join(options.outputDir, options.file || 'events.ndjson'); this.handleFile = null; }
  async handle(event) {
    if (!this.handleFile) { await mkdir(path.dirname(this.file), { recursive: true }); this.handleFile = await open(this.file, 'w', 0o600); }
    await this.handleFile.write(`${JSON.stringify(this.sanitize(event))}\n`);
    if (event.type === 'run:complete' || event.type === 'run:interrupted') { await this.handleFile.sync(); await this.handleFile.close(); this.handleFile = null; }
  }
  async dispose() { await this.handleFile?.close(); this.handleFile = null; }
}
