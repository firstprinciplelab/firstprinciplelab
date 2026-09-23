'use strict';

import { stableId, safeText } from '../Support/canonical.js';
import { FileConflictError, FileAuthorizationError, FileNotFoundError } from '../Errors/FileErrors.js';

function safeRecord(record) {
  return Object.freeze({
    id: record.id,
    event: record.event,
    aggregateType: record.aggregateType || null,
    aggregateId: record.aggregateId || null,
    organizationId: record.organizationId || null,
    status: record.status,
    attempts: Number(record.attempts || 0),
    replayCount: Number(record.replayCount || 0),
    error: record.error ? {
      code: record.error.code || null,
      message: safeText(record.error.message, 1000),
    } : null,
    payloadKeys: Object.freeze(Object.keys(record.payload || {}).sort()),
    createdAt: record.createdAt || null,
    updatedAt: record.updatedAt || null,
    deadLetteredAt: record.deadLetteredAt || null,
  });
}

export class FileOutboxOperationsService {
  constructor(options = {}) {
    this.repository = options.repository;
    this.identity = options.identity || null;
    this.reasonMinimum = Math.max(20, Number(options.reasonMinimum || 30));
    this.maxReplays = Math.max(1, Number(options.maxReplays || 3));
  }

  async requireRecentAuthentication(actor) {
    if (typeof this.identity?.requireRecentAuthentication === 'function') {
      await this.identity.requireRecentAuthentication(actor);
      return true;
    }
    if (process.env.NODE_ENV === 'production') {
      throw new FileAuthorizationError('Recent authentication is required for dead-letter replay.');
    }
    return true;
  }

  async list(options = {}) {
    const records = await this.repository.listDeadLetters(options);
    return Object.freeze(records.map(safeRecord));
  }

  async get(id) {
    const records = await this.repository.listOutbox({ id: String(id) });
    const record = records[0] || null;
    if (!record || record.status !== 'DEAD_LETTER') throw new FileNotFoundError('File dead letter was not found.');
    return safeRecord(record);
  }

  async replay(command, actor) {
    await this.requireRecentAuthentication(actor);
    const reason = safeText(command.reason, 3000);
    if (reason.length < this.reasonMinimum) {
      throw new TypeError(`Dead-letter replay reason must contain at least ${this.reasonMinimum} characters.`);
    }
    const current = await this.get(command.id);
    if (current.updatedAt !== command.expectedUpdatedAt) throw new FileConflictError('Dead letter changed before replay.');
    if (current.replayCount >= this.maxReplays) throw new FileConflictError('Dead-letter replay limit reached.');
    const replayed = await this.repository.replayDeadLetter(
      current.id,
      current.updatedAt,
      actor.id,
      reason,
      { maxReplays: this.maxReplays },
    );
    await this.repository.appendOperationsAudit({
      id: stableId('fpl-file-operations-audit', current.id, replayed.replayCount, actor.id),
      action: 'file.dead-letter.replayed',
      actorId: actor.id,
      organizationId: actor.organizationId || null,
      resourceType: 'file-outbox',
      resourceId: current.id,
      reason,
      result: { replayCount: replayed.replayCount },
      createdAt: new Date().toISOString(),
    });
    return safeRecord(replayed);
  }
}

export default FileOutboxOperationsService;
