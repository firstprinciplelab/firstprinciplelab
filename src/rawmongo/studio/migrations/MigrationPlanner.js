'use strict';

import { MigrationPlan } from './MigrationPlan.js';
import { MigrationSafetyClassifier } from './MigrationSafetyClassifier.js';

export class MigrationPlanner {
  constructor(options = {}) { this.classifier = options.classifier || new MigrationSafetyClassifier(options); }
  plan(input = {}) {
    const result = this.classifier.classifyAll(input.changes || [], input.context || input);
    return new MigrationPlan({
      ...input,
      changes: result.changes,
      safe: result.safe,
      online: result.online,
      highestRisk: result.highestRisk,
      approvals: result.approvals,
    });
  }
}

export default MigrationPlanner;
