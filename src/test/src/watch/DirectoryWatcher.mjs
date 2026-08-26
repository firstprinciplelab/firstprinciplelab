'use strict';

import path from 'node:path';
import { watch, opendir, stat } from 'node:fs/promises';

async function directories(root) {
  const output = [];
  const stack = [root];
  while (stack.length) {
    const directory = stack.pop();
    output.push(directory);
    let handle;
    try { handle = await opendir(directory); } catch { continue; }
    for await (const entry of handle) {
      if (entry.isDirectory() && entry.name !== 'node_modules' && entry.name !== '.git') stack.push(path.join(directory, entry.name));
    }
  }
  return output;
}

export class DirectoryWatcher {
  constructor(root, options = {}) {
    this.root = path.resolve(root);
    this.signal = options.signal;
    this.controllers = new Map();
    this.queue = [];
    this.waiters = [];
    this.closed = false;
  }

  async start() {
    await this.rescan();
    return this;
  }

  async rescan() {
    for (const directory of await directories(this.root)) {
      if (this.controllers.has(directory)) continue;
      const controller = new AbortController();
      this.controllers.set(directory, controller);
      void this._watch(directory, controller.signal);
    }
  }

  async _watch(directory, signal) {
    try {
      const iterator = watch(directory, { signal, persistent: true });
      for await (const event of iterator) {
        const file = event.filename ? path.join(directory, String(event.filename)) : directory;
        this._push({ eventType: event.eventType, file, timestamp: Date.now() });
        if (event.eventType === 'rename') {
          try { if ((await stat(file)).isDirectory()) await this.rescan(); } catch {}
        }
      }
    } catch (error) {
      if (error.name !== 'AbortError' && !this.closed) this._push({ eventType: 'error', file: directory, error, timestamp: Date.now() });
    }
  }

  _push(value) {
    if (this.waiters.length) this.waiters.shift()({ value, done: false });
    else this.queue.push(value);
  }

  next() {
    if (this.queue.length) return Promise.resolve({ value: this.queue.shift(), done: false });
    if (this.closed) return Promise.resolve({ value: undefined, done: true });
    return new Promise((resolve) => this.waiters.push(resolve));
  }
  [Symbol.asyncIterator]() { return this; }

  close() {
    if (this.closed) return;
    this.closed = true;
    for (const controller of this.controllers.values()) controller.abort();
    this.controllers.clear();
    for (const resolve of this.waiters.splice(0)) resolve({ value: undefined, done: true });
  }
}
