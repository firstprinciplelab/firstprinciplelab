'use strict';
import { BaseReporter } from './BaseReporter.mjs';
export class SummaryReporter extends BaseReporter {
  onRunComplete(summary) { this.write(`${JSON.stringify(this.sanitize(summary))}\n`); }
  onRunInterrupted(summary) { this.onRunComplete(summary); }
}
