'use strict';

import { createConfig } from '../../submodules/core/index.js';

/**
 * Create an isolated, already-loaded callable config facade for tests.
 * No process-global singleton state, file I/O, watchers, or last-known-good
 * persistence is enabled unless explicitly requested.
 */
export function createTestConfig(snapshot = {}, options = {}) {
  const config = createConfig({
    enterprise: {
      historyLimit: 32,
      historyMaxBytes: 8 * 1024 * 1024,
      auditLimit: 128,
      auditMaxBytes: 2 * 1024 * 1024,
      ...(options.enterprise || {}),
    },
  });
  config.loadSnapshot(snapshot, {
    profile: 'strict',
    allowSet: true,
    watch: false,
    lastKnownGood: false,
    ...options,
  });
  return config;
}

export class FakeSecretProvider {
  constructor(values = {}) {
    this.values = new Map(Object.entries(values));
    this.calls = [];
  }

  async resolve(ref) {
    this.calls.push(ref);
    const key = typeof ref === 'string' ? ref : ref?.key;
    if (!this.values.has(key)) throw new Error(`Missing fake secret: ${key}`);
    return { value: this.values.get(key), version: 'test' };
  }

  set(key, value) {
    this.values.set(String(key), value);
    return this;
  }
}

export class MemoryRolloutTransport {
  constructor() { this.listeners = new Map(); }

  async subscribe(channel, listener) {
    const set = this.listeners.get(channel) || new Set();
    set.add(listener);
    this.listeners.set(channel, set);
    return { unsubscribe: () => set.delete(listener), ready: async () => {} };
  }

  async publish(channel, payload) {
    const listeners = Array.from(this.listeners.get(channel) || []);
    for (const listener of listeners) queueMicrotask(() => listener(payload));
    return listeners.length;
  }
}
