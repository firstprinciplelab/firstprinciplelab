'use strict';

import { deepFreeze } from '../Support/canonical.js';

export class TransitionResult {
  constructor(input = {}) {
    this.ok = input.ok !== false;
    this.idempotent = input.idempotent === true;
    this.instance = input.instance || null;
    this.transition = input.transition || null;
    this.review = input.review || null;
    this.decision = input.decision || null;
    this.approval = input.approval || null;
    this.projection = input.projection || null;
    this.tasks = Object.freeze([...(input.tasks || [])]);
    this.events = Object.freeze([...(input.events || [])]);
    deepFreeze(this);
  }

  toJSON() {
    return { ...this };
  }
}

export default TransitionResult;
