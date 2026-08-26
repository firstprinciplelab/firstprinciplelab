'use strict';
import { BaseReporter } from './BaseReporter.mjs';
import { ArtifactWriter } from './ArtifactWriter.mjs';
import { escapeHtml } from '../internal/escaping.mjs';
export class HtmlReporter extends BaseReporter {
  constructor(options = {}) { super(options); this.tests = []; this.writer = new ArtifactWriter(options.outputDir); }
  onRunStart() { this.tests = []; }
  onTestPass(payload) { this.tests.push(payload); }
  onTestFail(payload) { this.tests.push(payload); }
  onTestSkip(payload) { this.tests.push(payload); }
  onTestTodo(payload) { this.tests.push(payload); }
  async onRunComplete(summary) { await this._write(summary); }
  async onRunInterrupted(summary) { await this._write(summary); }
  async _write(summary) {
    const safeTests = this.sanitize(this.tests);
    summary = this.sanitize(summary);
    const rows = safeTests.map((test) => `<tr class="${escapeHtml(test.status)}"><td>${escapeHtml(test.status)}</td><td>${escapeHtml(test.path?.join(' › '))}</td><td>${(test.durationMs || 0).toFixed(2)}ms</td><td><pre>${escapeHtml(test.error?.message || '')}</pre></td></tr>`).join('');
    const data = JSON.stringify({ summary, tests: safeTests }).replace(/</g, '\\u003c');
    const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>RawNode Test Report</title><style>body{font:14px system-ui;margin:2rem;color:#16181d}h1{margin:0 0 1rem}.summary{padding:1rem;border:1px solid #ccd2da;border-radius:10px}table{border-collapse:collapse;width:100%;margin-top:1rem}th,td{padding:.55rem;border-bottom:1px solid #e1e5ea;text-align:left;vertical-align:top}.passed td:first-child{color:#087f23}.failed td:first-child{color:#b00020}.skipped td:first-child,.todo td:first-child{color:#916100}pre{white-space:pre-wrap;margin:0}</style></head><body><h1>RawNode Test</h1><div class="summary">${summary.success ? 'PASS' : 'FAIL'} — ${summary.tests.passed} passed, ${summary.tests.failed} failed, ${summary.tests.skipped} skipped, ${summary.tests.todo} todo</div><table><thead><tr><th>Status</th><th>Test</th><th>Duration</th><th>Error</th></tr></thead><tbody>${rows}</tbody></table><script type="application/json" id="rawnode-test-data">${data}</script></body></html>`;
    await this.writer.write('index.html', html);
  }
}
