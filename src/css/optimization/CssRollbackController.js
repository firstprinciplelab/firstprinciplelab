'use strict';
export class CssRollbackController { constructor(options = {}) { this.apply = options.apply || null; this.history = []; } async rollback(candidate, context = {}) { const result = await this.apply?.(candidate.baseBuildId, context); const record = Object.freeze({ candidateId: candidate.id, buildId: candidate.baseBuildId, at: new Date().toISOString(), result: result || null }); this.history.push(record); return record; } snapshot() { return { count: this.history.length, recent: this.history.slice(-100) }; } }
export default CssRollbackController;
