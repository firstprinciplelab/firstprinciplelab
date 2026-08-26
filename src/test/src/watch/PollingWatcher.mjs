'use strict';

import path from 'node:path';
import { opendir, stat } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';

async function scan(root, output = new Map()) {
  const stack = [root];
  while (stack.length) {
    const directory = stack.pop();
    let handle;
    try { handle = await opendir(directory); } catch { continue; }
    for await (const entry of handle) {
      if (entry.name === 'node_modules' || entry.name === '.git') continue;
      const file = path.join(directory, entry.name);
      if (entry.isDirectory()) stack.push(file);
      else if (entry.isFile()) {
        try { const info = await stat(file); output.set(file, `${info.mtimeMs}:${info.size}`); } catch {}
      }
    }
  }
  return output;
}

export class PollingWatcher {
  constructor(root, options = {}) {
    this.root = path.resolve(root);
    this.interval = options.interval || 500;
    this.signal = options.signal;
    this.previous = new Map();
    this.closed = false;
  }
  async start() { this.previous = await scan(this.root); return this; }
  async *[Symbol.asyncIterator]() {
    while (!this.closed && !this.signal?.aborted) {
      await delay(this.interval, undefined, { signal: this.signal }).catch(() => {});
      if (this.closed || this.signal?.aborted) break;
      const current = await scan(this.root);
      for (const [file, fingerprint] of current) if (this.previous.get(file) !== fingerprint) yield { eventType: this.previous.has(file) ? 'change' : 'rename', file, timestamp: Date.now() };
      for (const file of this.previous.keys()) if (!current.has(file)) yield { eventType: 'rename', file, timestamp: Date.now() };
      this.previous = current;
    }
  }
  close() { this.closed = true; }
}
