'use strict';

import { once } from 'node:events';
import { Writable } from 'node:stream';
import { createInterface } from 'node:readline/promises';
import { stdin as defaultInput, stdout as defaultOutput, stderr as defaultError } from 'node:process';
import { OutputCapture } from './OutputCapture.js';
import { TerminalCapabilities, padEndVisible, sanitizeTerminal, visibleLength } from './TerminalCapabilities.js';
import { formatHuman, stableStringify, toJsonSafe } from '../support/serialization.js';
import { formatDurationMs } from '../support/duration.js';

const STYLE = Object.freeze({
  reset: '\x1b[0m', bold: '\x1b[1m', dim: '\x1b[2m', italic: '\x1b[3m', underline: '\x1b[4m', inverse: '\x1b[7m',
  red: '\x1b[31m', green: '\x1b[32m', yellow: '\x1b[33m', blue: '\x1b[34m', magenta: '\x1b[35m', cyan: '\x1b[36m', gray: '\x1b[90m',
  bgRed: '\x1b[41m', bgGreen: '\x1b[42m', bgYellow: '\x1b[43m', bgBlue: '\x1b[44m', bgMagenta: '\x1b[45m', bgCyan: '\x1b[46m', bgWhite: '\x1b[47m',
});

export class ConsoleIO {
  constructor(options = {}) {
    this.input = options.input || options.stdin || defaultInput;
    this.output = options.output || options.stdout || defaultOutput;
    this.errorOutput = options.errorOutput || options.stderr || defaultError;
    this.capabilities = options.capabilities || new TerminalCapabilities(this.output, {
      color: options.color,
      colorLevel: options.colorLevel,
      unicode: options.unicode,
    });
    const requested = String(options.format || (options.json ? 'json' : 'auto')).toLowerCase();
    this.format = requested === 'auto' ? (this.capabilities.isTTY ? 'ansi' : 'plain') : requested;
    this.quiet = options.quiet === true;
    this.verbose = Number(options.verbose || 0);
    this.noInteraction = options.noInteraction === true;
    this.assumeYes = options.assumeYes === true;
    this.sanitize = options.sanitize === true;
    this.maxCapturedItems = Math.max(1, Number(options.maxCapturedItems) || 2_000);
    this.maxCapturedBytes = Math.max(1_024, Number(options.maxCapturedBytes) || 4 * 1024 * 1024);
    this.colorsEnabled = this.format === 'ansi' && this.capabilities.colorLevel > 0;
    this.records = [];
    this.recordBytes = 0;
    this.recordsTruncated = false;
    this.directOutput = { stdout: '', stderr: '', bytes: { stdout: 0, stderr: 0 }, truncated: { stdout: false, stderr: false } };
    this._drains = [];
    this._progress = new Set();
    this._closed = false;
  }

  get machine() { return ['json', 'jsonl', 'prometheus'].includes(this.format); }
  isMachine() { return this.machine; }

  setVerbosity({ quiet = this.quiet, verbose = this.verbose } = {}) {
    this.quiet = !!quiet;
    this.verbose = Number(verbose || 0);
    return this;
  }

  style(name, value) {
    const input = this.sanitize ? sanitizeTerminal(value) : String(value ?? '');
    const code = STYLE[name];
    return this.colorsEnabled && code ? `${code}${input}${STYLE.reset}` : input;
  }

  red(value) { return this.style('red', value); }
  green(value) { return this.style('green', value); }
  yellow(value) { return this.style('yellow', value); }
  blue(value) { return this.style('blue', value); }
  magenta(value) { return this.style('magenta', value); }
  cyan(value) { return this.style('cyan', value); }
  gray(value) { return this.style('gray', value); }
  bold(value) { return this.style('bold', value); }
  italic(value) { return this.style('italic', value); }
  underline(value) { return this.style('underline', value); }
  inverse(value) { return this.style('inverse', value); }
  bgRed(value) { return this.style('bgRed', value); }
  bgGreen(value) { return this.style('bgGreen', value); }
  bgYellow(value) { return this.style('bgYellow', value); }
  bgBlue(value) { return this.style('bgBlue', value); }
  bgMagenta(value) { return this.style('bgMagenta', value); }
  bgCyan(value) { return this.style('bgCyan', value); }
  bgWhite(value) { return this.style('bgWhite', value); }

  record(level, message, metadata = null) {
    if (this.records.length >= this.maxCapturedItems || this.recordBytes >= this.maxCapturedBytes) {
      this.recordsTruncated = true;
      return null;
    }
    const entry = Object.freeze({
      at: new Date().toISOString(),
      level,
      message: String(message ?? ''),
      metadata: metadata == null ? null : toJsonSafe(metadata),
    });
    let bytes = 0;
    try { bytes = Buffer.byteLength(JSON.stringify(entry)); } catch { bytes = Buffer.byteLength(entry.message); }
    if (this.recordBytes + bytes > this.maxCapturedBytes) {
      this.recordsTruncated = true;
      return null;
    }
    this.records.push(entry);
    this.recordBytes += bytes;
    return entry;
  }

  write(value, options = {}) {
    if (this._closed) return false;
    const channel = options.stderr ? this.errorOutput : this.output;
    let text = typeof value === 'string' || Buffer.isBuffer(value)
      ? value
      : formatHuman(value, { colors: this.colorsEnabled });
    if (this.sanitize && typeof text === 'string') text = sanitizeTerminal(text);
    const accepted = channel.write(text);
    if (!accepted) this._drains.push(once(channel, 'drain').catch(() => {}));
    return accepted;
  }

  log(...values) {
    return this.line(values.map((value) => typeof value === 'string'
      ? value
      : formatHuman(value, { colors: this.colorsEnabled })).join(' '));
  }
  info(message, metadata = null) { this.record('info', message, metadata); if (!this.quiet && !this.machine) this.line(this.cyan(`ℹ ${message}`)); }
  success(message, metadata = null) { this.record('success', message, metadata); if (!this.quiet && !this.machine) this.line(this.green(`✔ ${message}`)); }
  warning(message, metadata = null) { this.record('warning', message, metadata); if (!this.quiet && !this.machine) this.line(this.yellow(`⚠ ${message}`)); }
  warn(message, metadata = null) { return this.warning(message, metadata); }
  error(message, metadata = null) { this.record('error', message, metadata); if (!this.machine) this.line(this.red(`✖ ${message}`), { stderr: true }); }
  critical(message, metadata = null) { this.record('critical', message, metadata); if (!this.machine) this.line(`${this.bold(this.bgRed(' CRITICAL '))} ${this.red(message)}`, { stderr: true }); }
  debug(message, metadata = null) { this.record('debug', message, metadata); if (this.verbose > 0 && !this.quiet && !this.machine) this.line(this.gray(message)); }
  highlight(message, metadata = null) { this.record('highlight', message, metadata); if (!this.quiet && !this.machine) this.line(this.bold(this.magenta(message))); }

  section(title) {
    this.record('section', title);
    if (this.quiet || this.machine) return;
    this.line('');
    this.line(this.bold(this.blue(title)));
    this.line(this.blue('─'.repeat(Math.max(1, visibleLength(title)))));
  }

  line(message = '', options = {}) {
    this.record(options.stderr ? 'stderr' : 'line', message);
    if ((this.quiet && !options.stderr) || this.machine) return false;
    return this.write(`${String(message ?? '')}\n`, options);
  }

  table(rows = [], options = {}) {
    if (!Array.isArray(rows) || rows.length === 0) return;
    const normalized = rows.map((row) => Array.from(row || [], (cell) => String(cell ?? '')));
    this.record('table', '', normalized);
    if (this.quiet || this.machine) return;
    const columns = Math.max(...normalized.map((row) => row.length));
    const widths = Array.from({ length: columns }, (_value, index) => Math.min(
      options.maxColumnWidth || Math.max(20, Math.floor(this.capabilities.columns / Math.max(1, columns))),
      Math.max(...normalized.map((row) => visibleLength(row[index] || ''))),
    ));
    normalized.forEach((row, rowIndex) => {
      this.line(row.map((cell, index) => padEndVisible(truncateVisible(cell, widths[index]), widths[index])).join(options.separator || '  '));
      if (rowIndex === 0 && options.header !== false) this.line(widths.map((width) => '-'.repeat(width)).join(options.separator || '  '));
    });
  }

  progress(total = 100, options = {}) {
    const progress = new ConsoleProgress(this, total, options);
    this._progress.add(progress);
    progress.onceDone = () => this._progress.delete(progress);
    return progress;
  }

  async ask(question, defaultValue = '', options = {}) {
    if (this.noInteraction || !this.input?.isTTY) return defaultValue;
    const rl = createInterface({ input: this.input, output: this.output, terminal: true });
    try {
      const suffix = defaultValue !== '' ? ` (${defaultValue})` : '';
      const answer = await rl.question(`${question}${suffix}: `, { signal: options.signal });
      const value = String(answer || '').trim();
      return value || defaultValue;
    } finally { rl.close(); }
  }

  async secret(question, options = {}) {
    if (this.noInteraction || !this.input?.isTTY) return options.defaultValue || '';
    const target = this.output;
    const masked = new Writable({
      write(chunk, encoding, callback) {
        const text = Buffer.isBuffer(chunk) ? chunk.toString(encoding || 'utf8') : String(chunk);
        const visible = text.includes(question) || /[\r\n]/.test(text)
          ? text
          : '*'.repeat(Math.max(1, Array.from(text).length));
        try {
          const accepted = target.write(visible, encoding);
          if (!accepted) target.once('drain', callback);
          else callback();
        } catch (error) { callback(error); }
      },
    });
    masked.isTTY = target?.isTTY === true;
    masked.columns = target?.columns;
    masked.rows = target?.rows;
    const rl = createInterface({ input: this.input, output: masked, terminal: true });
    try {
      const answer = await rl.question(`${question}: `, { signal: options.signal });
      return String(answer || '') || options.defaultValue || '';
    } finally {
      rl.close();
      masked.end();
    }
  }

  async confirm(question, defaultValue = false, options = {}) {
    if (this.assumeYes) return true;
    const hint = defaultValue ? 'Y/n' : 'y/N';
    const answer = await this.ask(`${question} (${hint})`, '', options);
    if (!answer) return defaultValue;
    return ['y', 'yes', 'true', '1'].includes(String(answer).toLowerCase());
  }

  async select(question, choices = [], options = {}) {
    if (!Array.isArray(choices) || choices.length === 0) throw new TypeError('select() requires non-empty choices.');
    if (this.noInteraction || !this.input?.isTTY) return choices[options.defaultIndex || 0];
    this.line('');
    this.line(question);
    choices.forEach((choice, index) => this.line(`  ${index + 1}) ${choice}`));
    const answer = await this.ask('Select option', String((options.defaultIndex || 0) + 1), options);
    const index = Number(answer) - 1;
    return Number.isInteger(index) && index >= 0 && index < choices.length
      ? choices[index]
      : choices[options.defaultIndex || 0];
  }

  async captureConsole(callback, options = {}) {
    if (!this.machine || options.enabled === false) return await callback();
    const capture = new OutputCapture({ maxBytes: options.maxBytes || this.maxCapturedBytes });
    try { return await capture.run(callback); }
    finally { this._mergeDirectOutput(capture.snapshot()); }
  }

  _mergeDirectOutput(snapshot) {
    for (const channel of ['stdout', 'stderr']) {
      this.directOutput[channel] += snapshot[channel] || '';
      this.directOutput.bytes[channel] += Number(snapshot.bytes?.[channel] || 0);
      this.directOutput.truncated[channel] ||= snapshot.truncated?.[channel] === true;
    }
  }

  adapter() { return this.legacyConsole(); }
  legacyConsole() {
    return Object.freeze({
      log: (...values) => this.log(...values),
      line: (value = '') => this.line(value),
      info: (...values) => this.info(values.join(' ')),
      success: (...values) => this.success(values.join(' ')),
      warn: (...values) => this.warning(values.join(' ')),
      warning: (...values) => this.warning(values.join(' ')),
      error: (...values) => this.error(values.join(' ')),
      debug: (...values) => this.debug(values.join(' ')),
      table: (rows, options) => this.table(rows, options),
      progress: (total, options) => this.progress(total, options),
      write: (value, options) => this.write(value, options),
    });
  }

  async renderResult(result, options = {}) {
    if (this.format === 'json') this.write(`${stableStringify(result)}\n`, { stderr: false });
    else if (this.format === 'jsonl') this.write(`${JSON.stringify(toJsonSafe(result))}\n`, { stderr: false });
    else if (this.format === 'prometheus') this.write(`${options.prometheus || result?.data || ''}${String(options.prometheus || result?.data || '').endsWith('\n') ? '' : '\n'}`);
    await this.flush();
  }

  async flush() {
    for (const progress of [...this._progress]) progress.stop();
    if (this._drains.length) await Promise.allSettled(this._drains.splice(0));
  }

  async close() { this._closed = true; await this.flush(); }

  snapshot() {
    return {
      format: this.format,
      quiet: this.quiet,
      verbose: this.verbose,
      records: [...this.records],
      recordsTruncated: this.recordsTruncated,
      direct: {
        stdout: this.directOutput.stdout,
        stderr: this.directOutput.stderr,
        bytes: { ...this.directOutput.bytes },
        truncated: { ...this.directOutput.truncated },
      },
    };
  }
}

class ConsoleProgress {
  constructor(io, total, options = {}) {
    this.io = io;
    this.total = Math.max(1, Number(total) || 1);
    this.current = 0;
    this.width = Math.max(10, Number(options.width) || 30);
    this.label = options.label || '';
    this.startedAt = Date.now();
    this.done = false;
    this.onceDone = null;
  }

  tick(step = 1, message = '') {
    if (this.done) return this;
    this.current = Math.min(this.total, this.current + Math.max(0, Number(step) || 0));
    this.render(message);
    if (this.current >= this.total) this.stop();
    return this;
  }

  set(value, message = '') {
    this.current = Math.max(0, Math.min(this.total, Number(value) || 0));
    this.render(message);
    return this;
  }

  render(message = '') {
    if (this.io.quiet || this.io.machine) return;
    const percent = Math.floor((this.current / this.total) * 100);
    if (!this.io.capabilities.isTTY) {
      if (this.current >= this.total) this.io.line(`${this.label || 'Progress'}: ${percent}% ${message}`.trim());
      return;
    }
    const filled = Math.floor((percent / 100) * this.width);
    const bar = '█'.repeat(filled) + '-'.repeat(this.width - filled);
    this.io.write(`\r${this.label ? `${this.label} ` : ''}[${bar}] ${percent}% ${message}`.trimEnd());
  }

  stop() {
    if (this.done) return;
    this.done = true;
    if (!this.io.quiet && !this.io.machine && this.io.capabilities.isTTY) {
      this.io.write(`  ${formatDurationMs(Date.now() - this.startedAt)}\n`);
    }
    this.onceDone?.();
  }
}

function truncateVisible(value, width) {
  if (visibleLength(value) <= width) return value;
  const chars = Array.from(value);
  let output = '';
  for (const char of chars) {
    if (visibleLength(output + char + '…') > width) break;
    output += char;
  }
  return `${output}…`;
}

export { stripAnsi, sanitizeTerminal, visibleLength, visibleLength as visibleWidth, padEndVisible } from './TerminalCapabilities.js';
export { stableStringify as stringifySafe } from '../support/serialization.js';
export default ConsoleIO;
