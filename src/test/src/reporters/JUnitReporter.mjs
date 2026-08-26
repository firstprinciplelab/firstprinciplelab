'use strict';
import { BaseReporter } from './BaseReporter.mjs';
import { ArtifactWriter } from './ArtifactWriter.mjs';
import { escapeXml } from '../internal/escaping.mjs';
export class JUnitReporter extends BaseReporter {
  constructor(options = {}) { super(options); this.tests = []; this.writer = new ArtifactWriter(options.outputDir); }
  onRunStart() { this.tests = []; }
  onTestPass(payload) { this.tests.push(payload); }
  onTestFail(payload) { this.tests.push(payload); }
  onTestSkip(payload) { this.tests.push(payload); }
  onTestTodo(payload) { this.tests.push(payload); }
  async onRunComplete(summary) { await this._write(summary); }
  async onRunInterrupted(summary) { await this._write(summary); }
  async _write(summary) {
    const cases = this.tests.map((rawTest) => {
      const test = this.sanitize(rawTest);
      const name = escapeXml(test.name);
      const classname = escapeXml((test.path || []).slice(0, -1).join('.'));
      let body = '';
      if (test.status === 'failed') body = `<failure message="${escapeXml(test.error?.message || 'failure')}">${escapeXml(test.error?.stack || test.error?.message || '')}</failure>`;
      else if (test.status === 'skipped' || test.status === 'todo') body = `<skipped message="${test.status}"/>`;
      return `<testcase classname="${classname}" name="${name}" time="${((test.durationMs || 0) / 1000).toFixed(6)}">${body}</testcase>`;
    }).join('');
    summary = this.sanitize(summary);
    const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<testsuite name="rawnode-test" tests="${summary.tests.total}" failures="${summary.tests.failed}" skipped="${summary.tests.skipped + summary.tests.todo}" time="${(summary.durationMs / 1000).toFixed(6)}">${cases}</testsuite>\n`;
    await this.writer.write('junit.xml', xml);
  }
}
