'use strict';

import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';

function stable(value) {
  if (Array.isArray(value)) return value.map(stable);
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(
    Object.keys(value).sort().map((key) => [key, stable(value[key])]),
  );
}

function fingerprint(value) {
  return crypto
    .createHash('sha256')
    .update(JSON.stringify(stable(value)))
    .digest('hex');
}

async function atomicWrite(file, content) {
  await fs.mkdir(path.dirname(file), { recursive: true });
  const temporary = `${file}.${process.pid}.${Date.now()}.tmp`;
  await fs.writeFile(temporary, content, { mode: 0o600 });
  await fs.rename(temporary, file);
}

async function callFirst(targets, methods, variants) {
  for (const target of targets.filter(Boolean)) {
    for (const method of methods) {
      if (typeof target?.[method] !== 'function') continue;

      for (const arguments_ of variants) {
        try {
          const value = await target[method](...arguments_);
          if (value !== undefined) return value;
        } catch {
          // Try another contract.
        }
      }
    }
  }
  return null;
}

export default class DurabilityCheckpoint {
  constructor({ directory, ownerEmail, workflowSubjectId } = {}) {
    this.directory = path.resolve(directory);
    this.ownerEmail = ownerEmail;
    this.workflowSubjectId = workflowSubjectId;
  }

  async snapshot(runtime) {
    const identityTargets = [
      runtime?.identity,
      runtime?.identityService,
      runtime?.identityRepository,
      runtime?.identity?.repository,
    ];

    const workflowTargets = [
      runtime?.workflow,
      runtime?.workflowService,
      runtime?.workflowRepository,
      runtime?.workflow?.repository,
    ];

    const account = await callFirst(
      identityTargets,
      ['findAccountByEmail', 'getAccountByEmail', 'accountByEmail', 'findByEmail'],
      [
        [this.ownerEmail],
        [{ email: this.ownerEmail }],
      ],
    );

    const workflow = await callFirst(
      workflowTargets,
      ['findInstanceBySubject', 'getInstanceBySubject', 'findBySubject', 'instanceForSubject'],
      [
        [this.workflowSubjectId],
        [{ subjectId: this.workflowSubjectId }],
      ],
    );

    const value = stable({
      schema: 'fpl.institutional-durability-checkpoint.v1',
      owner: account
        ? {
            id: String(account.id || account.accountId || account._id || ''),
            status: account.status || null,
            credentialVersion: account.credentialVersion ?? null,
          }
        : null,
      workflow: workflow
        ? {
            id: String(workflow.id || workflow.instanceId || workflow._id || ''),
            subjectId: workflow.subjectId || workflow.subject?.id || this.workflowSubjectId,
            state: workflow.state || workflow.currentState || null,
            version: workflow.version ?? null,
          }
        : null,
    });

    return Object.freeze({ ...value, fingerprint: fingerprint(value) });
  }

  async prepare(runtime) {
    const snapshot = await this.snapshot(runtime);
    const file = path.join(this.directory, 'before-restart.json');
    await atomicWrite(file, `${JSON.stringify(snapshot, null, 2)}\n`);
    return Object.freeze({ file, snapshot });
  }

  async verify(runtime) {
    const file = path.join(this.directory, 'before-restart.json');
    const previous = JSON.parse(await fs.readFile(file, 'utf8'));
    const current = await this.snapshot(runtime);

    const previousComparable = {
      schema: previous.schema,
      owner: previous.owner,
      workflow: previous.workflow,
    };

    const currentComparable = {
      schema: current.schema,
      owner: current.owner,
      workflow: current.workflow,
    };

    const matches = fingerprint(previousComparable) === fingerprint(currentComparable);

    const result = Object.freeze({
      matches,
      previous,
      current,
      verifiedAt: new Date().toISOString(),
    });

    await atomicWrite(
      path.join(this.directory, 'after-restart.json'),
      `${JSON.stringify(result, null, 2)}\n`,
    );

    return result;
  }
}
