'use strict';

import path from 'node:path';
import { createHash } from 'node:crypto';
import { readFile, stat } from 'node:fs/promises';
import { GenerationTransaction } from './GenerationTransaction.js';
import { PathPolicy } from './PathPolicy.js';
import { renderUnifiedDiff } from './DiffRenderer.js';

/**
 * Immutable-intent generation plan.
 *
 * Compatibility forms:
 *   new GenerationPlan({ root, name })
 *   new GenerationPlan(root, { name })
 */
export class GenerationPlan {
  constructor(rootOrOptions = {}, maybeOptions = {}) {
    const options = typeof rootOrOptions === 'string'
      ? { ...maybeOptions, root: rootOrOptions }
      : { ...(rootOrOptions || {}) };
    this.name = options.name || options.metadata?.generator || 'generation';
    this.root = path.resolve(options.root || process.cwd());
    this.policy = options.policy || new PathPolicy(this.root, options.pathPolicy);
    this.operations = [];
    this.metadata = { ...(options.metadata || {}) };
    this.createdAt = new Date().toISOString();
    this.transactionOptions = { ...(options.transaction || {}) };
  }

  write(target, content, options = {}) {
    const absolute = this.policy.assert(path.isAbsolute(String(target))
      ? String(target)
      : path.resolve(this.root, String(target)));
    const bytes = Buffer.isBuffer(content) || content instanceof Uint8Array
      ? Buffer.from(content)
      : Buffer.from(String(content), options.encoding || 'utf8');
    this.operations.push(Object.freeze({
      type: 'write',
      target: absolute,
      content,
      bytes: bytes.byteLength,
      sha256: createHash('sha256').update(bytes).digest('hex'),
      options: Object.freeze({ ...options }),
    }));
    return this;
  }

  remove(target, options = {}) {
    const absolute = this.policy.assert(path.isAbsolute(String(target))
      ? String(target)
      : path.resolve(this.root, String(target)));
    this.operations.push(Object.freeze({
      type: 'remove',
      target: absolute,
      options: Object.freeze({ ...options }),
    }));
    return this;
  }

  delete(target, options = {}) { return this.remove(target, options); }

  get count() { return this.operations.length; }

  async inspect(options = {}) {
    const entries = [];
    for (const operation of this.operations) {
      const existing = await inspectPath(operation.target);
      let diff = '';
      if (operation.type === 'write' && options.diff !== false) {
        const before = existing.type === 'file' ? existing.content : '';
        const after = Buffer.isBuffer(operation.content) || operation.content instanceof Uint8Array
          ? Buffer.from(operation.content).toString(operation.options.encoding || 'utf8')
          : String(operation.content);
        diff = renderUnifiedDiff(before, after, {
          path: this.policy.relative(operation.target),
          from: `a/${this.policy.relative(operation.target)}`,
          to: `b/${this.policy.relative(operation.target)}`,
          maxLines: options.maxDiffLines,
        });
      }
      entries.push({
        type: operation.type,
        target: operation.target,
        relative: this.policy.relative(operation.target),
        bytes: operation.bytes,
        sha256: operation.sha256,
        options: { ...operation.options },
        existing: sanitizeExisting(existing),
        action: operation.type === 'remove'
          ? (existing.exists ? 'remove' : 'noop')
          : (existing.exists ? 'replace' : 'create'),
        diff,
      });
    }
    return Object.freeze({
      ok: true,
      dryRun: true,
      name: this.name,
      root: this.root,
      count: entries.length,
      createdAt: this.createdAt,
      metadata: Object.freeze({ ...this.metadata }),
      operations: Object.freeze(entries.map(Object.freeze)),
    });
  }

  async execute(options = {}) {
    if (options.dryRun === true) return await this.inspect(options);
    const transaction = options.transaction instanceof GenerationTransaction
      ? options.transaction
      : new GenerationTransaction({
          root: this.root,
          policy: this.policy,
          ...this.transactionOptions,
          ...(options.transaction || {}),
        });
    const journal = await transaction.apply(this, options);
    return Object.freeze({
      ok: journal.status === 'committed',
      dryRun: false,
      name: this.name,
      root: this.root,
      count: this.operations.length,
      operations: Object.freeze(journal.operations.map((operation) => Object.freeze({ ...operation }))),
      transactionId: journal.id,
      journal,
    });
  }

  toJSON(options = {}) {
    return {
      schemaVersion: 1,
      name: this.name,
      root: this.root,
      createdAt: this.createdAt,
      metadata: { ...this.metadata },
      operations: this.operations.map((operation) => ({
        ...operation,
        content: options.includeContent === true ? operation.content : undefined,
      })),
    };
  }
}

async function inspectPath(target) {
  try {
    const info = await stat(target);
    if (info.isFile()) {
      const content = await readFile(target, 'utf8').catch(() => '');
      return { exists: true, type: 'file', bytes: info.size, mode: info.mode & 0o777, content };
    }
    return { exists: true, type: info.isDirectory() ? 'directory' : 'other', bytes: info.size, mode: info.mode & 0o777 };
  } catch (error) {
    if (error?.code === 'ENOENT') return { exists: false, type: 'missing', bytes: 0, mode: null, content: '' };
    throw error;
  }
}

function sanitizeExisting(existing) {
  const { content: _content, ...safe } = existing;
  return Object.freeze(safe);
}

export default GenerationPlan;
