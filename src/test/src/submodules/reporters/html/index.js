'use strict';
const path = require('node:path');
const fs = require('node:fs/promises');
const { BaseReporter } = require('../base');

class HTMLReporter extends BaseReporter {
  constructor({ outDir, suiteName }) { super(); this.outDir = outDir; this.suiteName = suiteName || 'rawnode-test'; this.files = []; }
  onFileResult(r) { this.files.push(r); }
  async onRunComplete(sum) {
    const rows = [];
    for (const f of this.files) {
      for (const t of f.tests) {
        rows.push(`<tr class="${t.status}"><td>${escapeHtml(f.file)}</td><td>${escapeHtml(t.name)}</td><td>${t.status}</td><td>${t.duration} ms</td></tr>`);
      }
    }
    const html = `<!doctype html><meta charset="utf-8"><title>${escapeHtml(this.suiteName)} Report</title>
<style>body{font-family:system-ui,Segoe UI,Roboto,Helvetica,Arial,sans-serif; padding:24px;}
table{border-collapse:collapse;width:100%}th,td{border:1px solid #ddd;padding:8px}tr.passed{background:#f6fff6}tr.failed{background:#fff6f6}
.summary{margin-bottom:16px}</style>
<h1>${escapeHtml(this.suiteName)} Report</h1>
<div class="summary">Passed: ${sum.passed} &nbsp; Failed: ${sum.failed} &nbsp; Skipped: ${sum.skipped}</div>
<table><thead><tr><th>File</th><th>Test</th><th>Status</th><th>Duration</th></tr></thead><tbody>${rows.join('')}</tbody></table>`;
    await fs.mkdir(this.outDir, { recursive: true });
    await fs.writeFile(path.join(this.outDir, 'report.html'), html, 'utf8');
  }
}
function escapeHtml(s){return String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}
module.exports = { HTMLReporter };
