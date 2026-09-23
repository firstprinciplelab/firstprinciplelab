'use strict';

export class QuarantineMaintenanceService {
  constructor(options = {}) { this.reconciler = options.reconciler; }
  plan(options = {}) { return this.reconciler.planQuarantineCleanup(options); }
  apply(plan, actor, reason) { return this.reconciler.applyQuarantineCleanup(plan, actor, reason); }
}

export default QuarantineMaintenanceService;
