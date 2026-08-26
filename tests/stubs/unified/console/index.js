'use strict';

class BaseCommand {
  constructor(app) { this.app = app; }
}
export class UnifiedServeCommand extends BaseCommand {}
export class UnifiedRoutesCommand extends BaseCommand {}
export class UnifiedStatsCommand extends BaseCommand {}
