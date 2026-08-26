'use strict';
class ReporterAggregator {
  constructor(reporters) {
    this.reporters = reporters;
  }

  onRunStart(meta) { for (const r of this.reporters) { if (typeof r.onRunStart === 'function') { r.onRunStart(meta); } } }
  onEvent(ev) { for (const r of this.reporters) { if (typeof r.onEvent === 'function') { r.onEvent(ev); } } }
  onFileResult(fr) { for (const r of this.reporters) { if (typeof r.onFileResult === 'function') { r.onFileResult(fr); } } }
  onRetry(info) { for (const r of this.reporters) { if (typeof r.onRetry === 'function') { r.onRetry(info); } } }
  onRunComplete(summary) { for (const r of this.reporters) { if (typeof r.onRunComplete === 'function') { r.onRunComplete(summary); } } }
}
module.exports = { ReporterAggregator };
