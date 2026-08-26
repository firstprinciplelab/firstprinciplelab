'use strict';

import path from 'node:path';
import { BaseReporter } from './BaseReporter.mjs';
import { formatDuration } from '../internal/duration.mjs';
import { stripTerminalControls } from '../internal/escaping.mjs';

function indent(pathValue) { return '  '.repeat(Math.max(0, (pathValue?.length || 1) - 1)); }

export class SpecReporter extends BaseReporter {
  constructor(options = {}) { super(options); this.failures = []; this.started = false; }

  onRunStart(payload) {
    this.failures = [];
    this.started = true;
    this.write(`${this.styler.bold('RawNode Test')} ${this.styler.dim(`seed=${payload.seed} workers=${payload.concurrency}`)}\n\n`);
  }
  onTestPass(payload) {
    const duration = payload.durationMs >= 100 ? this.styler.yellow(formatDuration(payload.durationMs)) : this.styler.dim(formatDuration(payload.durationMs));
    const flaky = payload.flaky ? this.styler.yellow(` retry×${payload.attempts - 1}`) : '';
    this.write(`${indent(payload.path)}${this.styler.green('✓')} ${stripTerminalControls(payload.name)} ${duration}${flaky}\n`);
  }
  onTestSkip(payload) { this.write(`${indent(payload.path)}${this.styler.yellow('↷')} ${stripTerminalControls(payload.name)} ${this.styler.dim('(skipped)')}\n`); }
  onTestTodo(payload) { this.write(`${indent(payload.path)}${this.styler.cyan('•')} ${stripTerminalControls(payload.name)} ${this.styler.dim('(todo)')}\n`); }
  onTestFail(payload) {
    this.failures.push(payload);
    this.write(`${indent(payload.path)}${this.styler.red('✗')} ${stripTerminalControls(payload.name)} ${this.styler.dim(formatDuration(payload.durationMs || 0))}\n`);
  }
  onFileComplete(payload) {
    if (payload.infrastructureError) this.failures.push({ name: path.basename(payload.file), path: [payload.file], error: payload.infrastructureError });
  }
  onDiagnostic(payload) {
    if (payload?.mode !== 'warn') return;
    if (payload.type === 'sync-io') {
      this.writeError(`${this.styler.yellow('WARN')} ${stripTerminalControls(payload.operation)} used synchronous I/O in ${payload.origin || 'unknown'} code.
`);
    } else if (payload.type === 'event-loop-delay') {
      this.writeError(`${this.styler.yellow('WARN')} event loop delay ${Number(payload.delayMs || 0).toFixed(1)}ms in ${stripTerminalControls(payload.test || 'test')}.
`);
    }
  }
  onRunComplete(summary) { this._complete(summary); }
  onRunInterrupted(summary) { this._complete(summary); }

  _complete(summary) {
    if (this.failures.length) {
      this.write('\n');
      this.failures.forEach((failure, index) => {
        const error = failure.error || {};
        this.write(`${this.styler.red(`${index + 1}) ${failure.path?.join(' > ') || failure.name}`)}\n`);
        this.write(`${stripTerminalControls(this.sanitize(error.message || 'Unknown failure'))}\n`);
        if (error.diff) this.write(`${stripTerminalControls(this.sanitize(error.diff))}\n`);
        else if (error.stack) {
          const stack = String(error.stack).split('\n').slice(1).filter((line) => !line.includes('/rawnode-test/src/')).slice(0, 8).join('\n');
          if (stack) this.write(`${this.styler.dim(stripTerminalControls(this.sanitize(stack)))}\n`);
        }
        this.write('\n');
      });
    }
    const tests = summary.tests;
    const status = summary.success ? this.styler.green('PASS') : this.styler.red(summary.interrupted ? 'INTERRUPTED' : 'FAIL');
    this.write(`${status} ${tests.passed} passed, ${tests.failed} failed, ${tests.skipped} skipped, ${tests.todo} todo`);
    if (tests.flaky) this.write(`, ${this.styler.yellow(`${tests.flaky} flaky`)}`);
    this.write(` ${this.styler.dim(`in ${formatDuration(summary.durationMs)} (seed ${summary.seed})`)}\n`);
  }
}
