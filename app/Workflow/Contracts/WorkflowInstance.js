'use strict';

import { deepFreeze, isoDate, requiredString } from '../Support/canonical.js';

export class WorkflowInstance {
  constructor(input = {}) {
    this.id = requiredString(input.id, 'workflow instance id');
    this.definitionId = requiredString(input.definitionId, 'workflow definition id');
    this.definitionVersion = requiredString(input.definitionVersion, 'workflow definition version');
    this.definitionFingerprint = requiredString(input.definitionFingerprint, 'workflow definition fingerprint');
    this.subjectType = requiredString(input.subjectType, 'workflow subject type');
    this.subjectId = requiredString(input.subjectId, 'workflow subject id');
    this.subjectRevision = requiredString(input.subjectRevision, 'workflow subject revision');
    this.subjectFingerprint = requiredString(input.subjectFingerprint, 'workflow subject fingerprint');
    this.organizationId = input.organizationId == null ? null : String(input.organizationId);
    this.state = requiredString(input.state, 'workflow instance state');
    this.version = Number(input.version || 1);

    if (!Number.isSafeInteger(this.version) || this.version < 1) {
      throw new TypeError('workflow instance version must be a positive safe integer.');
    }

    this.authorId = input.authorId == null ? null : String(input.authorId);
    this.createdBy = requiredString(
      input.createdBy || input.authorId || 'system',
      'workflow creator',
    );
    this.createdAt = isoDate(input.createdAt || new Date(), 'workflow createdAt');
    this.updatedAt = isoDate(
      input.updatedAt || input.createdAt || new Date(),
      'workflow updatedAt',
    );
    this.metadata = deepFreeze({ ...(input.metadata || {}) });
    deepFreeze(this);
  }

  next(input = {}) {
    return new WorkflowInstance({
      ...this,
      ...input,
      version: this.version + 1,
      updatedAt: input.updatedAt || new Date(),
    });
  }

  toJSON() {
    return { ...this };
  }
}

export default WorkflowInstance;
