'use strict';

import { EventEmitter } from 'node:events';

/**
 * Backward-compatible RawNode command base with the enterprise invocation
 * context wired in. Legacy commands keep parse()/args/flags while newer
 * commands receive ConsoleIO, CommandInput, AbortSignal, and capability boot.
 */
export class Command extends EventEmitter {
  constructor(app) {
    super();
    this.app = app;
    this.signature = '';
    this.description = '';
    this.args = Object.create(null);
    this.flags = Object.create(null);
    this._inputArgs = [];
    this._context = null;
    this._io = null;
    this._input = null;
    this._quiet = false;
    this._verbose = false;
    this._startTime = 0n;
    this._colorsEnabled = !process.env.NO_COLOR && !process.env.CI && process.stdout?.isTTY === true;
    this.__rawNodeConsoleCommand = true;
  }

  setContext(context) { this._context = context || null; return this; }
  context() { return this._context; }
  get signal() { return this._context?.signal || null; }
  setIO(io) { this._io = io || null; return this; }
  io() { return this._io; }
  setInput(input) { this._input = input || null; return this; }
  input() { return this._input; }

  parse(inputArgs = []) {
    const signatureParts = String(this.signature || '').trim().split(/\s+/).filter(Boolean);
    const commandName = signatureParts[0] || '';
    this.args = Object.create(null);
    this.flags = Object.create(null);
    this._inputArgs = Array.isArray(inputArgs) ? [...inputArgs] : [];
    if (commandName !== inputArgs?.[0]) return false;

    const positionals = [];
    for (let index = 1; index < inputArgs.length; index++) {
      const token = inputArgs[index];
      if (typeof token !== 'string' || !token) continue;
      if (token.startsWith('--')) {
        const raw = token.slice(2);
        if (!raw) continue;
        const equal = raw.indexOf('=');
        const key = equal === -1 ? raw : raw.slice(0, equal);
        const inline = equal === -1 ? undefined : raw.slice(equal + 1);
        const next = inputArgs[index + 1];
        if (inline !== undefined) this.flags[key] = inline;
        else if (next !== undefined && !String(next).startsWith('-')) { this.flags[key] = next; index++; }
        else this.flags[key] = true;
        continue;
      }
      if (token.startsWith('-') && token.length > 1 && !/^-[0-9]/.test(token)) {
        for (const key of token.slice(1)) this.flags[key] = true;
        continue;
      }
      positionals.push(token);
    }

    let cursor = 0;
    for (const block of signatureParts.slice(1)) {
      if (!block.startsWith('{') || !block.endsWith('}')) continue;
      const raw = block.slice(1, -1).split(/\s+:\s+/)[0];
      if (raw.startsWith('--')) continue;
      const variadic = /[+*]$/.test(raw);
      const key = raw.replace(/[?+*]$/, '').split('=')[0];
      this.args[key] = variadic ? positionals.slice(cursor) : positionals[cursor++];
      if (variadic) cursor = positionals.length;
    }
    return true;
  }

  argument(key, fallback = undefined) {
    const value = this._input?.argument?.(key, undefined);
    if (value !== undefined) return value;
    return this.args?.[key] === undefined ? fallback : this.args[key];
  }

  option(key, fallback = undefined) {
    const value = this._input?.option?.(key, undefined);
    if (value !== undefined) return value;
    const direct = this.flags?.[key];
    if (direct !== undefined) return direct;
    const short = key === 'quiet' ? this.flags?.q : key === 'verbose' ? this.flags?.v : undefined;
    return short === undefined ? fallback : short;
  }

  hasOption(key) {
    if (typeof this._input?.hasOption === 'function') return this._input.hasOption(key);
    return this.option(key, undefined) !== undefined;
  }

  async resolveCapability(requires = [], options = {}) {
    const list = (Array.isArray(requires) ? requires : [requires]).filter(Boolean);
    const command = this._context?.command || String(this.signature || '').split(/\s+/)[0];
    if (typeof this.app?.bootConsole === 'function') {
      await this.app.bootConsole({
        name: command,
        boot: options.profile || 'application',
        requires: list,
        optional: options.optional || [],
        providers: options.providers || [],
        allowTransportStart: false,
        allowTransportAutoStart: false,
        allowBackgroundAutoStart: false,
      }, {
        command,
        signal: this.signal,
      });
    }
    return list.length === 1 ? this.app?.resolve?.(list[0]) : this.app;
  }

  async waitForAbort(signal = this.signal) {
    if (!signal) return;
    if (signal.aborted) return signal.reason;
    return await new Promise((resolve) => {
      signal.addEventListener('abort', () => resolve(signal.reason), { once: true });
    });
  }

  async ask(question, defaultValue = '') {
    if (this._io?.ask) return await this._io.ask(question, defaultValue, { signal: this.signal });
    if (!process.stdin.isTTY) return defaultValue;
    const { createInterface } = await import('node:readline/promises');
    const readline = createInterface({ input: process.stdin, output: process.stdout });
    try {
      const suffix = defaultValue ? ` (${defaultValue})` : '';
      const answer = await readline.question(`${question}${suffix}: `, { signal: this.signal || undefined });
      return String(answer || '').trim() || defaultValue;
    } finally { readline.close(); }
  }

  async confirm(question, defaultValue = false) {
    if (this._io?.confirm) return await this._io.confirm(question, defaultValue, { signal: this.signal });
    const answer = await this.ask(`${question} (${defaultValue ? 'Y/n' : 'y/N'})`);
    if (!answer) return defaultValue;
    return ['y', 'yes', 'true', '1'].includes(String(answer).toLowerCase());
  }

  async select(question, choices = []) {
    if (this._io?.select) return await this._io.select(question, choices, { signal: this.signal });
    if (!Array.isArray(choices) || !choices.length) throw new TypeError('select() requires non-empty choices.');
    this.line(''); this.line(question);
    choices.forEach((choice, index) => this.line(`  ${index + 1}) ${choice}`));
    const index = Number(await this.ask('Select option', '1')) - 1;
    return Number.isInteger(index) && index >= 0 && index < choices.length ? choices[index] : choices[0];
  }

  async handle() { throw new Error('Command must implement handle()'); }

  _style(code, value) { return this._colorsEnabled ? `\x1b[${code}m${value}\x1b[0m` : String(value); }
  red(value) { return this._style('0;31', value); }
  green(value) { return this._style('0;32', value); }
  yellow(value) { return this._style('0;33', value); }
  blue(value) { return this._style('0;34', value); }
  magenta(value) { return this._style('0;35', value); }
  cyan(value) { return this._style('0;36', value); }
  white(value) { return this._style('0;37', value); }
  gray(value) { return this._style('90', value); }
  bold(value) { return this._style('1', value); }
  italic(value) { return this._style('3', value); }
  underline(value) { return this._style('4', value); }
  inverse(value) { return this._style('7', value); }
  bgRed(value) { return this._style('41', value); }
  bgGreen(value) { return this._style('42', value); }
  bgYellow(value) { return this._style('43', value); }
  bgBlue(value) { return this._style('44', value); }
  bgMagenta(value) { return this._style('45', value); }
  bgCyan(value) { return this._style('46', value); }
  bgWhite(value) { return this._style('47', value); }

  info(message) { if (!this._quiet) return this._io?.info?.(message) ?? console.log(this.cyan(`ℹ ${message}`)); }
  success(message) { if (!this._quiet) return this._io?.success?.(message) ?? console.log(this.green(`✔ ${message}`)); }
  warning(message) { if (!this._quiet) return this._io?.warning?.(message) ?? console.log(this.yellow(`⚠ ${message}`)); }
  error(message) { return this._io?.error?.(message) ?? console.error(this.red(`✖ ${message}`)); }
  critical(message) { return this._io?.error?.(message, { critical: true }) ?? console.error(`${this.bold(this.bgRed(' CRITICAL '))} ${this.red(message)}`); }
  debug(message) { if (this._verbose && !this._quiet) return this._io?.debug?.(message) ?? console.log(this.gray(message)); }
  verbose(message) { return this.debug(message); }
  highlight(message) { return this._io?.line?.(message) ?? console.log(this.bold(this.magenta(message))); }
  section(title) { if (!this._quiet) return this._io?.section?.(title) ?? (console.log(`\n${this.bold(this.blue(title))}`), console.log(this.blue('─'.repeat(String(title).length)))); }
  line(message = '') { return this._io?.line?.(message) ?? console.log(message); }

  setVerbosity({ quiet = false, verbose = false } = {}) { this._quiet = quiet; this._verbose = verbose; return this; }
  _startTimer() { this._startTime = process.hrtime.bigint(); }
  _doneTimer() {
    if (this._quiet || !this._startTime) return;
    const ms = Number(process.hrtime.bigint() - this._startTime) / 1e6;
    this._io?.line?.(`\nCompleted in ${ms.toFixed(2)}ms`) ?? console.log(this.gray(`\nCompleted in ${ms.toFixed(2)}ms`));
  }

  table(rows = [], options = {}) {
    if (this._io?.table) return this._io.table(rows, options);
    if (!Array.isArray(rows) || !rows.length) return;
    const widths = [];
    for (const row of rows) row.forEach((cell, index) => { widths[index] = Math.max(widths[index] || 0, String(cell).length); });
    rows.forEach((row, index) => {
      console.log(row.map((cell, column) => String(cell).padEnd(widths[column])).join('  '));
      if (index === 0) console.log(widths.map((width) => '-'.repeat(width)).join('  '));
    });
  }

  progress(total = 100, options = {}) {
    if (this._io?.progress) return this._io.progress(total, options);
    let current = 0;
    return { tick: (step = 1) => {
      if (this._quiet) return;
      current += step;
      const percent = Math.min(100, Math.floor(current / Math.max(1, total) * 100));
      const filled = Math.floor(percent / 100 * 30);
      process.stdout.write(`\r[${'█'.repeat(filled)}${'-'.repeat(30 - filled)}] ${percent}%`);
      if (percent >= 100) process.stdout.write('\n');
    } };
  }
}

export default Command;

