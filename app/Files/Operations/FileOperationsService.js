'use strict';

export class FileOperationsService {
  constructor(options = {}) {
    this.health = options.health;
    this.reconciler = options.reconciler;
    this.quarantine = options.quarantine;
    this.outbox = options.outbox;
    this.recovery = options.recovery;
    this.repository = options.repository || options.outbox?.repository || null;
  }

  async overview() {
    const [health, reconciliation, recovery, deadLetters, audit] = await Promise.all([
      this.health.snapshot(),
      this.reconciler.inspect(),
      this.recovery.snapshot(),
      this.outbox.list({ limit: 25 }),
      this.repository?.listOperationsAudit?.({}, { limit: 50 }) || [],
    ]);
    return Object.freeze({ health, reconciliation, recovery, deadLetters, audit });
  }

  healthSnapshot() { return this.health.snapshot(); }
  reconciliation() { return this.reconciler.inspect(); }
  deadLetters(options = {}) { return this.outbox.list(options); }
  deadLetter(id) { return this.outbox.get(id); }
  replay(command, actor) { return this.outbox.replay(command, actor); }
  planQuarantineCleanup(options = {}) { return this.quarantine.plan(options); }
  applyQuarantineCleanup(plan, actor, reason) { return this.quarantine.apply(plan, actor, reason); }
  recoverySnapshot(options = {}) { return this.recovery.snapshot(options); }
}

export default FileOperationsService;
