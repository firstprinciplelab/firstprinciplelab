'use strict';

import { deepFreeze } from '../support/index.js';
import { EditorCommentError } from '../errors/EditorStudioError.js';

export class EditorCommentAnchor {
  constructor(input = {}) {
    const type = String(input.type || (input.range ? 'range' : 'block'));
    if (!['document', 'block', 'range'].includes(type)) throw new EditorCommentError(`Unsupported editor comment anchor type [${type}].`);
    if (type !== 'document' && !input.blockId) throw new EditorCommentError('Block and range comment anchors require blockId.');
    this.type = type;
    this.blockId = input.blockId == null ? null : String(input.blockId);
    this.start = Number.isSafeInteger(Number(input.start)) ? Number(input.start) : null;
    this.end = Number.isSafeInteger(Number(input.end)) ? Number(input.end) : null;
    this.version = Number.isSafeInteger(Number(input.version)) ? Number(input.version) : null;
    this.context = deepFreeze({ ...(input.context || {}) });
    if (type === 'range' && (this.start == null || this.end == null || this.start < 0 || this.end < this.start)) throw new EditorCommentError('Range comment anchors require a valid start/end range.');
    Object.freeze(this);
  }
  static create(input) { return input instanceof EditorCommentAnchor ? input : new EditorCommentAnchor(input); }
  toJSON() { return { type: this.type, blockId: this.blockId, start: this.start, end: this.end, version: this.version, context: this.context }; }
}
export default EditorCommentAnchor;
