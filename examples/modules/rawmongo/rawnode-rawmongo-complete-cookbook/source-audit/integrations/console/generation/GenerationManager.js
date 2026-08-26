'use strict';

import path from 'node:path';
import { GenerationPlan } from './GenerationPlan.js';
import { GenerationTransaction } from './GenerationTransaction.js';
import { PathPolicy } from './PathPolicy.js';
import { StubRegistry } from './StubRegistry.js';

/** Fluent application-scoped generation facade with path containment. */
export class GenerationManager {
  constructor(options = {}) {
    this.root = path.resolve(options.root || process.cwd());
    this.storage = path.resolve(options.storage || path.join(this.root, 'storage/framework/console/generation'));
    this.allowedRoots = new Set((options.allowedRoots || ['app', 'src', 'config', 'resources', 'routes', 'database', 'storage', 'tests']).map(normalizeRoot));
    this.fsync = options.fsync !== false;
    this.followSymlinks = options.followSymlinks === true;
    this.backup = options.backup !== false;
    this.stubs = options.stubs || new StubRegistry({ duplicate: options.stubDuplicate || 'error' });
  }

  plan(nameOrOptions = 'generation', options = {}) {
    const input = typeof nameOrOptions === 'object'
      ? { ...nameOrOptions }
      : { ...options, name: String(nameOrOptions || 'generation') };
    const policy = input.policy || new PathPolicy(this.root, {
      followSymlinks: input.followSymlinks ?? this.followSymlinks,
      ...(input.pathPolicy || {}),
    });
    return new GenerationPlan({
      root: this.root,
      policy,
      ...input,
      transaction: {
        storage: this.storage,
        fsync: input.fsync ?? this.fsync,
        backup: input.backup ?? this.backup,
        ...(input.transaction || {}),
      },
    });
  }

  transaction(options = {}) {
    return new GenerationTransaction({
      root: this.root,
      storage: this.storage,
      fsync: this.fsync,
      backup: this.backup,
      pathPolicy: { followSymlinks: this.followSymlinks },
      ...options,
    });
  }

  render(stub, data = {}) { return this.stubs.render(stub, data); }
  registerStub(name, renderer, options = {}) { this.stubs.register(name, renderer, options); return this; }

  path(relative) {
    const normalized = String(relative || '').replace(/\\/g, '/').replace(/^\/+/, '');
    const first = normalized.split('/')[0];
    if (!this.allowedRoots.has(first)) throw new Error(`Generation target root [${first || '(empty)'}] is not allowed.`);
    return path.resolve(this.root, normalized);
  }

  write(plan, relative, content, options = {}) { plan.write(this.path(relative), content, options); return plan; }
  remove(plan, relative, options = {}) { plan.remove(this.path(relative), options); return plan; }
}

function normalizeRoot(value) { return String(value || '').replace(/\\/g, '/').replace(/^\/+|\/+$/g, '').split('/')[0]; }
export default GenerationManager;
