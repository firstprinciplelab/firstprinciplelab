'use strict';

import { EditorNotFoundError } from '../core/EditorError.js';
import { DiffService } from './DiffService.js';

export class RevisionService {
  constructor(options = {}) {
    this.history = options.history || null;
    this.diffService = options.diffService || new DiffService();
  }

  list(documentId, options = {}) {
    return this.history?.listRevisions?.(documentId, options) || [];
  }

  async get(documentId, version, options = {}) {
    const revision = await this.history?.findRevision?.(documentId, version, options);
    if (!revision) throw new EditorNotFoundError(`Editor revision ${version} was not found.`, {
      code: 'EDITOR_REVISION_NOT_FOUND',
      details: { documentId, version: Number(version) },
    });
    return revision;
  }

  async compare(documentId, leftVersion, rightVersion, options = {}) {
    const [left, right] = await Promise.all([
      this.get(documentId, leftVersion, options),
      this.get(documentId, rightVersion, options),
    ]);
    return this.diffService.compare(left.document, right.document);
  }
}
