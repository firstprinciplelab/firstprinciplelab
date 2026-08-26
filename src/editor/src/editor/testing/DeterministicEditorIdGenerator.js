'use strict';

function clean(value) {
  return String(value || 'rn').replace(/[^a-zA-Z0-9_-]/g, '_').replace(/_+/g, '_').replace(/^_+|_+$/g, '') || 'rn';
}

export class DeterministicEditorIdGenerator {
  constructor(options = {}) {
    this.seed = clean(options.seed || 'test');
    this.sequence = Math.max(0, Number(options.start) || 0);
  }

  create(prefix = 'rn') {
    this.sequence++;
    return `${clean(prefix)}_${this.seed}_${String(this.sequence).padStart(6, '0')}`;
  }

  reset(value = 0) {
    this.sequence = Math.max(0, Number(value) || 0);
    return this;
  }
}
