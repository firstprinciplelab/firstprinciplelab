'use strict';
import { BaseReporter } from './BaseReporter.mjs';
import { ArtifactWriter } from './ArtifactWriter.mjs';
export class JsonReporter extends BaseReporter {
  constructor(options = {}) { super(options); this.events = []; this.writer = new ArtifactWriter(options.outputDir); this.maxEvents = options.maxEvents || 100_000; this.file = options.file || 'results.json'; }
  async handle(event) {
    if (event.type === 'run:start') this.events = [];
    const safeEvent = this.sanitize(event);
    if (this.events.length < this.maxEvents) this.events.push(safeEvent);
    if (event.type === 'run:complete' || event.type === 'run:interrupted') {
      await this.writer.write(this.file, `${JSON.stringify({ schemaVersion: 1, summary: this.sanitize(event.payload), events: this.events }, null, 2)}\n`);
    }
  }
}
