'use strict';
const path = require('node:path');
const fs = require('node:fs/promises');
const { BaseReporter } = require('../base');

class JUnitReporter extends BaseReporter {
  constructor({ outDir, suiteName }) { super(); this.outDir = outDir; this.suiteName = suiteName || 'rawnode-test'; this.files = []; }
  onFileResult(r) { this.files.push(r); }
  async onRunComplete(sum) {
    let cases = '';
    for (const f of this.files) {
      for (const t of f.tests) {
        const name = `${path.basename(f.file)}: ${t.name}`;
        if (t.status === 'passed') {
          cases += `<testcase classname="${escapeXml(this.suiteName)}" name="${escapeXml(name)}" time="${(t.duration/1000).toFixed(3)}"/>`;
        } else {
          const msg = t.error && t.error.message ? t.error.message : 'Error';
          const stack = t.error && t.error.stack ? t.error.stack : '';
          cases += `<testcase classname="${escapeXml(this.suiteName)}" name="${escapeXml(name)}" time="${(t.duration/1000).toFixed(3)}">` +
                   `<failure message="${escapeXml(msg)}"><![CDATA[${stack}]]></failure></testcase>`;
        }
      }
    }
    const xml = `<?xml version="1.0" encoding="UTF-8"?>` +
      `<testsuite name="${escapeXml(this.suiteName)}" tests="${sum.passed+sum.failed+sum.skipped}" failures="${sum.failed}" skipped="${sum.skipped}">${cases}</testsuite>`;
    await fs.mkdir(this.outDir, { recursive: true });
    await fs.writeFile(path.join(this.outDir, 'junit.xml'), xml, 'utf8');
  }
}
function escapeXml(s){return String(s).replace(/[<>&"']/g,c=>({"<":"&lt;",">":"&gt;","&":"&amp;",'"':"&quot;","'":"&apos;"}[c]));}
module.exports = { JUnitReporter };
