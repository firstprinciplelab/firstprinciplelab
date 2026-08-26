'use strict';

import { createInterface } from 'node:readline/promises';

export function tokenizeNavigatorInput(value, options = {}) {
  const input = String(value ?? '');
  const maxBytes = Math.max(128, Number(options.maxBytes) || 16 * 1024);
  const maxTokens = Math.max(1, Number(options.maxTokens) || 256);
  if (Buffer.byteLength(input) > maxBytes) throw new Error(`Navigator input exceeds ${maxBytes} bytes.`);
  if (input.includes('\0')) throw new Error('Navigator input cannot contain NUL bytes.');

  const output = [];
  let token = '';
  let quote = null;
  let escaped = false;
  const push = () => {
    if (!token.length) return;
    output.push(token);
    token = '';
    if (output.length > maxTokens) throw new Error(`Navigator input exceeds ${maxTokens} tokens.`);
  };

  for (const char of input) {
    const code = char.codePointAt(0);
    if (code < 0x20 && !/\s/.test(char)) throw new Error('Navigator input contains unsupported control characters.');
    if (escaped) { token += char; escaped = false; continue; }
    if (char === '\\') { escaped = true; continue; }
    if (quote) {
      if (char === quote) quote = null;
      else token += char;
      continue;
    }
    if (char === '"' || char === "'") { quote = char; continue; }
    if (/\s/.test(char)) { push(); continue; }
    token += char;
  }
  if (escaped) token += '\\';
  if (quote) throw new Error(`Unterminated ${quote} quote in navigator input.`);
  push();
  return output;
}

/**
 * One persistent readline session with an explicit line queue.
 *
 * Using readline.question() repeatedly can lose lines when scripted or piped
 * test input arrives faster than the next question is installed. The queue
 * keeps navigation deterministic while preserving normal TTY editing/echo.
 */
export class NavigatorInput {
  constructor(io, options = {}) {
    if (!io) throw new TypeError('NavigatorInput requires ConsoleIO.');
    this.io = io;
    this.options = options;
    this.readline = null;
    this.closed = false;
    this.ended = false;
    this.lines = [];
    this.waiters = [];
  }

  open() {
    if (this.readline || this.closed) return this;
    this.readline = createInterface({
      input: this.io.input,
      output: this.io.output,
      terminal: this.io.input?.isTTY === true && this.io.output?.isTTY === true,
      historySize: 0,
      removeHistoryDuplicates: true,
    });
    this.readline.on('line', (line) => this._deliver(String(line ?? '')));
    this.readline.once('close', () => {
      this.ended = true;
      while (this.waiters.length) this.waiters.shift().resolve(null);
    });
    return this;
  }

  _deliver(line) {
    if (this.waiters.length) this.waiters.shift().resolve(line);
    else this.lines.push(line);
  }

  async question(prompt = 'Input', options = {}) {
    if (this.closed) return null;
    this.open();
    this.io.write(`${prompt}: `);
    if (this.lines.length) return String(this.lines.shift()).trim();
    if (this.ended) return null;

    return await new Promise((resolve) => {
      const waiter = { resolve: (value) => {
        options.signal?.removeEventListener?.('abort', onAbort);
        resolve(value == null ? null : String(value).trim());
      } };
      const onAbort = () => {
        const index = this.waiters.indexOf(waiter);
        if (index >= 0) this.waiters.splice(index, 1);
        waiter.resolve(null);
      };
      if (options.signal?.aborted) return onAbort();
      options.signal?.addEventListener?.('abort', onAbort, { once: true });
      this.waiters.push(waiter);
    });
  }

  tokenize(value) { return tokenizeNavigatorInput(value, this.options); }

  close() {
    if (this.closed) return;
    this.closed = true;
    while (this.waiters.length) this.waiters.shift().resolve(null);
    try { this.readline?.close?.(); } catch {}
    this.readline = null;
  }

  [Symbol.dispose]() { this.close(); }
}

export default NavigatorInput;
