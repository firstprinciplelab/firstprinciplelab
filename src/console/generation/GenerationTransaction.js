'use strict';

import path from 'node:path';
import { mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import { AtomicWriter } from './AtomicWriter.js';
import { PathPolicy } from './PathPolicy.js';

function id() { return `${Date.now()}-${process.pid}-${randomBytes(5).toString('hex')}`; }

/** Applies a GenerationPlan with durable rollback metadata. */
export class GenerationTransaction {
  constructor(options = {}) {
    this.root = path.resolve(options.root || process.cwd());
    this.policy = options.policy || new PathPolicy(this.root, options.pathPolicy);
    this.writer = options.writer || new AtomicWriter({ root: this.root, policy: this.policy, fsync: options.fsync === true });
    this.storage = path.resolve(options.storage || path.join(this.root, 'storage/framework/console/generation'));
  }

  async apply(plan, options = {}) {
    const transactionId = options.id || id();
    const journalPath = path.join(this.storage, `${transactionId}.json`);
    const backups = path.join(this.storage, transactionId);
    const journal = {
      schemaVersion: 1,
      id: transactionId,
      name: plan.name,
      root: this.root,
      status: options.dryRun ? 'dry-run' : 'applying',
      createdAt: new Date().toISOString(),
      operations: [],
    };

    for (const operation of plan.operations) {
      const target = this.policy.assert(operation.target);
      const existing = await snapshot(target, backups, this.root, options.dryRun === true);
      journal.operations.push({ type: operation.type, target, existing, applied: false });
    }
    if (options.dryRun) return journal;

    await mkdir(this.storage, { recursive: true, mode: 0o700 });
    await writeFile(journalPath, `${JSON.stringify(journal, null, 2)}\n`, { mode: 0o600 });
    try {
      for (let index = 0; index < plan.operations.length; index++) {
        const operation = plan.operations[index];
        if (operation.type === 'write') {
          const overwrite = operation.options.overwrite
            ?? operation.options.force
            ?? true;
          await this.writer.write(operation.target, operation.content, {
            ...operation.options,
            overwrite: overwrite !== false,
          });
        } else if (operation.type === 'remove') {
          await rm(operation.target, { recursive: operation.options.recursive === true, force: operation.options.force !== false });
        } else throw new TypeError(`Unsupported generation operation: ${operation.type}`);
        journal.operations[index].applied = true;
        await writeFile(journalPath, `${JSON.stringify(journal, null, 2)}\n`, { mode: 0o600 });
      }
      journal.status = 'committed';
      journal.committedAt = new Date().toISOString();
      await writeFile(journalPath, `${JSON.stringify(journal, null, 2)}\n`, { mode: 0o600 });
      return journal;
    } catch (error) {
      journal.status = 'failed';
      journal.error = { name: error?.name || 'Error', code: error?.code || null, message: error?.message || String(error) };
      await this.rollback(journal, { journalPath });
      const rolledBack = new Error(`Generation transaction rolled back after failure: ${error?.message || error}`, { cause: error });
      rolledBack.name = 'GenerationTransactionError';
      rolledBack.code = 'CONSOLE_GENERATION_ROLLED_BACK';
      rolledBack.journal = journal;
      throw rolledBack;
    }
  }

  async rollback(journalOrPath, options = {}) {
    const journal = typeof journalOrPath === 'string'
      ? JSON.parse(await readFile(journalOrPath, 'utf8'))
      : journalOrPath;
    for (const operation of [...journal.operations].reverse()) {
      if (!operation.applied) continue;
      if (operation.existing?.backup) {
        const bytes = await readFile(operation.existing.backup);
        await this.writer.write(operation.target, bytes, { overwrite: true, mode: operation.existing.mode });
      } else await rm(operation.target, { recursive: true, force: true });
      operation.rolledBack = true;
    }
    journal.status = 'rolled-back';
    journal.rolledBackAt = new Date().toISOString();
    if (options.journalPath || typeof journalOrPath === 'string') {
      const file = options.journalPath || journalOrPath;
      await writeFile(file, `${JSON.stringify(journal, null, 2)}\n`, { mode: 0o600 });
    }
    return journal;
  }
}

async function snapshot(target, backupRoot, root, dryRun) {
  try {
    const info = await stat(target);
    if (!info.isFile()) return { exists: true, type: info.isDirectory() ? 'directory' : 'other', mode: info.mode & 0o777 };
    const relative = path.relative(root, target);
    const backup = path.join(backupRoot, relative);
    if (!dryRun) {
      await mkdir(path.dirname(backup), { recursive: true, mode: 0o700 });
      await writeFile(backup, await readFile(target), { mode: 0o600 });
    }
    return { exists: true, type: 'file', mode: info.mode & 0o777, backup: dryRun ? null : backup };
  } catch (error) {
    if (error?.code === 'ENOENT') return { exists: false };
    throw error;
  }
}

export default GenerationTransaction;
