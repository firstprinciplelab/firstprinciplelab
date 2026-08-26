'use strict';

import { clone, deepFreeze } from '../support/index.js';

export class StorageScenario {
  constructor(input = {}) {
    this.name = String(input.name || 'default');
    this.definition = input.definition || input.asset || null;
    this.filename = input.filename || 'fixture.bin';
    this.contentType = input.contentType || 'application/octet-stream';
    this.data = deepFreeze(clone(input.data || {}, { circular: 'throw' }));
    this.content = input.content ?? Buffer.alloc(0);
    this.options = deepFreeze(clone(input.options || {}, { circular: 'throw' }));
    this.expected = deepFreeze(clone(input.expected || {}, { circular: 'throw' }));
    Object.freeze(this);
  }
  static create(input) { return input instanceof this ? input : new this(input); }
  toJSON() { return { name: this.name, definition: this.definition, filename: this.filename, contentType: this.contentType, data: this.data, options: this.options, expected: this.expected, content: Buffer.isBuffer(this.content) ? `[Bytes:${this.content.length}]` : this.content }; }
}

export default StorageScenario;
