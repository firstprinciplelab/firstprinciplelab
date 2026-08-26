'use strict';

import assert from 'node:assert/strict';
import { ConsoleIO } from '../io/ConsoleIO.js';
import { OutputRecorder } from './OutputRecorder.js';
import { ScriptedInput } from './ScriptedInput.js';

export class ConsoleHarness {
  constructor(manager, options = {}) {
    if (!manager) throw new TypeError('ConsoleHarness requires a ConsoleManager.');
    this.manager = manager;
    this.options = options;
    this.last = null;
  }

  async run(command, args = [], options = {}) {
    const output = options.output || new OutputRecorder({ isTTY: options.isTTY === true });
    const errorOutput = options.errorOutput || new OutputRecorder({ isTTY: options.isTTY === true });
    const input = options.input || new ScriptedInput(options.answers || [], { isTTY: options.isTTY !== false });
    const io = options.io || new ConsoleIO({
      input, output, errorOutput,
      format: options.format || 'plain', color: false,
      quiet: options.quiet, verbose: options.verbose ?? options.verbosity ?? 0,
      noInteraction: options.noInteraction ?? !(options.interactive ?? options.answers?.length > 0),
      assumeYes: options.yes === true,
    });
    const result = await this.manager.runCommand(command, args, { ...options, io });
    this.last = { result, output, errorOutput, io };
    return this.last;
  }

  assertSuccessful() { assert.equal(this.last?.result?.ok, true, JSON.stringify(this.last?.result?.toJSON?.() || this.last?.result, null, 2)); return this; }
  assertFailed() { assert.equal(this.last?.result?.ok, false); return this; }
  assertExitCode(code) { assert.equal(this.last?.result?.exitCode, code); return this; }
  assertOutputContains(value) { assert.match(this.last?.output?.text?.() || '', value instanceof RegExp ? value : new RegExp(String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))); return this; }
  assertErrorContains(value) { assert.match(this.last?.errorOutput?.text?.() || '', value instanceof RegExp ? value : new RegExp(String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))); return this; }
  json() { return JSON.parse(this.last?.output?.text?.() || '{}'); }
}

export default ConsoleHarness;
