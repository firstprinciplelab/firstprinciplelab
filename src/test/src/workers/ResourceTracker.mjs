'use strict';

import asyncHooks from 'node:async_hooks';
import { currentExecutionContext } from '../runtime/ExecutionContext.mjs';

export class ResourceTracker {
  constructor(options = {}) {
    this.captureStacks = options.captureStacks === true;
    this.ignored = new Set(options.ignoredTypes || []);
    this.resources = new Map();
    this.hook = null;
  }

  start() {
    if (this.hook) return this;
    this.hook = asyncHooks.createHook({
      init: (asyncId, type, triggerAsyncId) => {
        const context = currentExecutionContext();
        if (!context?.testId || this.ignored.has(type)) return;
        this.resources.set(asyncId, {
          asyncId,
          triggerAsyncId,
          type,
          testId: context.testId,
          createdAt: Date.now(),
          stack: this.captureStacks ? new Error(`Async resource ${type} created here`).stack : undefined,
        });
      },
      destroy: (asyncId) => { this.resources.delete(asyncId); },
      promiseResolve: (asyncId) => { this.resources.delete(asyncId); },
    });
    this.hook.enable();
    return this;
  }

  snapshot(testId) {
    return Array.from(this.resources.values()).filter((resource) => resource.testId === testId);
  }

  clear(testId) {
    for (const [id, resource] of this.resources) if (!testId || resource.testId === testId) this.resources.delete(id);
  }

  stop() {
    this.hook?.disable();
    this.hook = null;
    this.resources.clear();
  }
}
