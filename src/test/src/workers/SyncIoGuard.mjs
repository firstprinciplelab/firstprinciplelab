'use strict';

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { currentExecutionContext } from '../runtime/ExecutionContext.mjs';

const METHODS = Object.keys(fs).filter((name) => name.endsWith('Sync') && typeof fs[name] === 'function');
const FRAMEWORK_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SELF_FILE = fileURLToPath(import.meta.url);

function normalizedStackPath(value) {
  return String(value || '')
    .replaceAll('file://', '')
    .replaceAll('\\', '/');
}

function classifyOrigin(stack) {
  const self = normalizedStackPath(SELF_FILE);
  const framework = normalizedStackPath(FRAMEWORK_ROOT);
  const lines = String(stack || '').split('\n').slice(1);
  for (const line of lines) {
    const normalized = normalizedStackPath(line);
    if (!normalized || normalized.includes(self)) continue;
    if (normalized.includes('node:internal') || normalized.includes('(internal/')) continue;
    return normalized.includes(framework) ? 'framework' : 'user';
  }
  return 'unknown';
}

function shouldBlock(mode, origin) {
  if (mode === 'all') return true;
  if (mode === 'enforce') return origin !== 'framework';
  if (mode === 'framework-only') return origin === 'framework';
  return false;
}

export class SyncIoGuard {
  constructor({ mode = 'off', onViolation = null } = {}) {
    this.mode = mode;
    this.onViolation = onViolation;
    this.restores = [];
  }

  install() {
    if (this.mode === 'off' || this.restores.length) return this;
    for (const name of METHODS) {
      const original = fs[name];
      const guard = this;
      fs[name] = function rawNodeTestSyncGuard(...args) {
        const context = currentExecutionContext();
        if (context?.testId) {
          const stack = new Error(`Synchronous I/O: fs.${name}`).stack;
          const origin = classifyOrigin(stack);
          const violation = {
            type: 'sync-io',
            operation: `fs.${name}`,
            origin,
            mode: guard.mode,
            testId: context.testId,
            stack,
          };
          try { guard.onViolation?.(violation); } catch {}
          if (shouldBlock(guard.mode, origin)) {
            const error = new Error(`Synchronous filesystem operation blocked by RawNode Test: fs.${name}`);
            error.code = 'RNT_SYNC_IO_BLOCKED';
            error.operation = `fs.${name}`;
            error.origin = origin;
            throw error;
          }
        }
        return original.apply(this, args);
      };
      this.restores.push(() => { fs[name] = original; });
    }
    return this;
  }

  restore() {
    for (const restore of this.restores.splice(0).reverse()) restore();
  }
}
