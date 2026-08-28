'use strict';

import { mkdir, open, rename, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { createHmac, randomUUID } from 'node:crypto';
import { IdentityConfigurationError } from '../Errors/IdentityErrors.js';
import { canonicalJson, sha256, nowIso, stableId } from '../Support/canonical.js';

async function atomicWrite(path, bytes) {
  await mkdir(dirname(path), { recursive: true });
  const temporary = `${path}.${process.pid}.${randomUUID()}.tmp`;
  const handle = await open(temporary, 'wx', 0o600);
  try { await handle.writeFile(bytes); await handle.sync(); } finally { await handle.close(); }
  await rename(temporary, path);
}

export default class DurablePublicationProjectionService {
  constructor({ repository, config, audit, root = process.cwd(), clock = Date }) { this.repository = repository; this.config = config; this.audit = audit; this.root = root; this.clock = clock; }

  sign(contentHash) {
    const secret = this.config.projections.secret;
    if (!secret) {
      if (this.config.projections.requireSignature) throw new IdentityConfigurationError('FPL_PUBLIC_PROJECTION_SECRET is required.');
      return null;
    }
    return createHmac('sha256', secret).update(contentHash).digest('hex');
  }

  async persist({ actor, workflowInstanceId, workflowDefinition, subjectId, subjectRevisionId, projection }) {
    const serialized = canonicalJson(projection);
    const contentHash = sha256(serialized);
    const signature = this.sign(contentHash);
    const createdAt = nowIso(this.clock);
    const record = {
      id: stableId('fpl-projection'), workflowInstanceId, workflowDefinition,
      subjectId, subjectRevisionId, contentHash, signature, algorithm: signature ? 'hmac-sha256' : 'sha256',
      status: 'COMPILED', visibility: 'PUBLIC', createdBy: actor.id, createdAt,
      payload: projection,
    };
    const stored = await this.repository.transaction(async ({ session }) => {
      const saved = await this.repository.saveProjection(record, { session });
      await this.audit.append({ type: 'publication.projection.persisted', actorId: actor.id, organizationId: actor.organizationId, subjectType: 'publication-revision', subjectId: subjectRevisionId, details: { projectionId: record.id, contentHash, signature: Boolean(signature) } }, { session });
      await this.repository.appendOutbox({ id: stableId('fpl-outbox'), type: 'PublicationProjectionCompiled', status: 'PENDING', aggregateId: subjectId, payload: { projectionId: record.id, subjectId, subjectRevisionId, contentHash }, attempts: 0, createdAt }, { session });
      return saved;
    });
    const directory = resolve(this.root, this.config.projections.directory, subjectId, subjectRevisionId);
    const file = resolve(directory, `${contentHash}.json`);
    const manifest = { schema: 'fpl-publication-projection@1', ...record, payload: projection };
    await atomicWrite(file, `${JSON.stringify(manifest, null, 2)}\n`);
    await writeFile(resolve(directory, 'CURRENT'), `${contentHash}\n`, { mode: 0o600 });
    return { record: stored, file };
  }
}
