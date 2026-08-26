'use strict';

import { clone } from '../support/index.js';

export class PhoneLintReport {
  constructor(input = {}) {
    this.definition = input.definition || null;
    this.story = input.story || null;
    this.errors = Object.freeze([...(input.errors || [])]);
    this.warnings = Object.freeze([...(input.warnings || [])]);
    this.checks = Object.freeze([...(input.checks || [])]);
    this.metrics = Object.freeze({ ...(input.metrics || {}) });
    this.ok = this.errors.length === 0 && (input.strict !== true || this.warnings.length === 0);
    Object.freeze(this);
  }
  toJSON() { return { ok: this.ok, definition: this.definition, story: this.story, errors: clone(this.errors), warnings: clone(this.warnings), checks: clone(this.checks), metrics: clone(this.metrics) }; }
}
export default PhoneLintReport;
