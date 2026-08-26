'use strict';

import path from 'node:path';
import { PaymentOperationDeniedError } from '../errors/PaymentStudioError.js';
import {
  atomicWrite,
  clone,
  ensureInside,
  fileExists,
  randomId,
  readJsonFile,
  sha256,
  stableStringify,
} from '../support/index.js';

export class PaymentApprovalService {
  constructor(options = {}) {
    this.root = path.resolve(options.root || process.cwd());
    this.driver = options.driver || 'memory';
    this.directory = ensureInside(
      this.root,
      path.resolve(this.root, options.directory || 'storage/app/private/payment/approvals'),
      'payment approvals path',
    );
    this.collection = options.collection
      || options.db?.collection?.(options.collectionName || 'payment_operation_approvals')
      || null;
    this.ttlMs = options.ttlMs || 15 * 60_000;
    this.memory = new Map();
  }

  async request(plan, options = {}) {
    const now = Date.now();
    const digest = planDigest(plan);
    const record = {
      id: options.id || randomId('approval'),
      digest,
      plan: clone(plan, { circular: 'throw' }),
      status: 'pending',
      requestedBy: options.actor || null,
      requestedAt: new Date(now).toISOString(),
      expiresAt: new Date(now + (options.ttlMs || this.ttlMs)).toISOString(),
      approvedBy: null,
      approvedAt: null,
      consumedBy: null,
      consumedAt: null,
      reason: options.reason || null,
    };
    await this._put(record);
    return clone(record);
  }

  async approve(id, options = {}) {
    const record = await this.require(id);
    if (record.status !== 'pending') {
      throw new PaymentOperationDeniedError(`Approval [${id}] is ${record.status}.`, {
        code: 'PAYMENT_APPROVAL_STATE_INVALID',
      });
    }
    if (Date.parse(record.expiresAt) <= Date.now()) {
      throw new PaymentOperationDeniedError(`Approval [${id}] has expired.`, {
        code: 'PAYMENT_APPROVAL_EXPIRED',
      });
    }
    const updated = {
      ...record,
      status: 'approved',
      approvedBy: options.actor || null,
      approvedAt: new Date().toISOString(),
      approvalReason: options.reason || null,
    };
    await this._put(updated, { replace: true });
    return clone(updated);
  }

  async reject(id, options = {}) {
    const record = await this.require(id);
    if (!['pending', 'approved'].includes(record.status)) {
      throw new PaymentOperationDeniedError(`Approval [${id}] is ${record.status}.`, {
        code: 'PAYMENT_APPROVAL_STATE_INVALID',
      });
    }
    const updated = {
      ...record,
      status: 'rejected',
      rejectedBy: options.actor || null,
      rejectedAt: new Date().toISOString(),
      rejectionReason: options.reason || null,
    };
    await this._put(updated, { replace: true });
    return clone(updated);
  }

  async verify(id, plan, options = {}) {
    const record = await this.require(id);
    const digest = planDigest(plan);
    const ok = record.status === 'approved'
      && record.digest === digest
      && Date.parse(record.expiresAt) > Date.now();
    if (!ok && options.throw !== false) {
      throw new PaymentOperationDeniedError(
        'Payment approval is missing, expired, rejected, consumed, or does not match the operation plan.',
        {
          code: 'PAYMENT_APPROVAL_INVALID',
          details: {
            id,
            status: record.status,
            digestMatches: record.digest === digest,
          },
        },
      );
    }
    return { ok, record: clone(record), digestMatches: record.digest === digest };
  }

  async claim(id, plan, options = {}) {
    const digest = planDigest(plan);
    const now = new Date();
    if (this.driver === 'rawmongo' && this.collection?.findOneAndUpdate) {
      const result = await this.collection.findOneAndUpdate(
        {
          id: String(id),
          status: 'approved',
          digest,
          expiresAt: { $gt: now },
        },
        {
          $set: {
            status: 'consumed',
            consumedBy: options.actor || null,
            consumedAt: now,
          },
        },
        { returnDocument: 'after' },
      );
      const record = result?.value || result;
      if (!record) {
        throw new PaymentOperationDeniedError('Payment approval could not be claimed.', {
          code: 'PAYMENT_APPROVAL_CLAIM_FAILED',
          details: { id },
        });
      }
      return clone(normalizeRecord(record));
    }

    const verified = await this.verify(id, plan);
    const updated = {
      ...verified.record,
      status: 'consumed',
      consumedBy: options.actor || null,
      consumedAt: now,
    };
    await this._put(updated, { replace: true });
    return clone(updated);
  }

  async get(id) {
    if (this.driver === 'rawmongo') {
      return normalizeRecord(await this.collection?.findOne?.({ id: String(id) }) || null);
    }
    if (this.driver === 'filesystem') {
      return await fileExists(this.fileFor(id)) ? await readJsonFile(this.fileFor(id)) : null;
    }
    return this.memory.get(String(id)) || null;
  }

  async require(id) {
    const record = await this.get(id);
    if (!record) {
      throw new PaymentOperationDeniedError(`Payment approval [${id}] was not found.`, {
        code: 'PAYMENT_APPROVAL_NOT_FOUND',
      });
    }
    return record;
  }

  async _put(record, options = {}) {
    if (this.driver === 'rawmongo') {
      if (!this.collection) {
        throw new PaymentOperationDeniedError('Approval collection is unavailable.', {
          code: 'PAYMENT_APPROVAL_STORE_UNAVAILABLE',
        });
      }
      const document = mongoRecord(record);
      if (options.replace) {
        await this.collection.replaceOne?.({ id: record.id }, document, { upsert: true });
      } else {
        await this.collection.insertOne?.(document);
      }
      return;
    }
    if (this.driver === 'filesystem') {
      await atomicWrite(this.fileFor(record.id), `${JSON.stringify(record, null, 2)}\n`, { mode: 0o600 });
      return;
    }
    this.memory.set(record.id, Object.freeze(clone(record, { circular: 'throw' })));
  }

  fileFor(id) {
    return ensureInside(
      this.directory,
      path.join(this.directory, `${String(id).replace(/[^A-Za-z0-9._-]/g, '_')}.json`),
      'payment approval file',
    );
  }
}

function planDigest(plan) {
  return plan?.digest || sha256(stableStringify(plan));
}
function mongoRecord(record) {
  const output = clone(record, { circular: 'throw' });
  for (const key of ['requestedAt', 'expiresAt', 'approvedAt', 'rejectedAt', 'consumedAt']) {
    if (output[key]) output[key] = new Date(output[key]);
  }
  return output;
}
function normalizeRecord(record) {
  if (!record) return null;
  const output = clone(record, { circular: 'throw' });
  for (const key of ['requestedAt', 'expiresAt', 'approvedAt', 'rejectedAt', 'consumedAt']) {
    if (record[key] instanceof Date) output[key] = record[key].toISOString();
  }
  return output;
}

export default PaymentApprovalService;
