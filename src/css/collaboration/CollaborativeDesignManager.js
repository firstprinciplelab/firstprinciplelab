'use strict';
import { DesignSession } from './DesignSession.js';
import { DesignOperation } from './DesignOperation.js';
import { DesignOperationLog } from './DesignOperationLog.js';
import { DesignConflictResolver } from './DesignConflictResolver.js';
import { DesignPresence } from './DesignPresence.js';
import { DesignCommentStore } from './DesignCommentStore.js';
import { DesignReview } from './DesignReview.js';
import { DesignTimeTravel } from './DesignTimeTravel.js';
import { deepFreeze } from '../intelligence/support.js';
export class CollaborativeDesignManager { constructor(options = {}) { this.maxSessions = Math.max(1, Number(options.maxSessions || 1000)); this.sessions = new Map(); this.logs = new Map(); this.conflicts = options.conflicts || new DesignConflictResolver(); this.presence = options.presence || new DesignPresence(options.presenceOptions); this.comments = options.comments || new DesignCommentStore(options.commentOptions); this.reviews = new Map(); this.timeTravel = options.timeTravel || new DesignTimeTravel(); this.events = options.events || null; }
  session(id) { return this._session(id).snapshot(); }
  createSession(input = {}) { if (this.sessions.size >= this.maxSessions) throw Object.assign(new RangeError('Collaborative design session limit exceeded.'), { code: 'CSS_DESIGN_SESSION_LIMIT' }); const session = new DesignSession(input); this.sessions.set(session.id, session); this.logs.set(session.id, new DesignOperationLog(input.logOptions)); this.events?.emit?.('css:design:session-created', session.snapshot()); return session.snapshot(); }
  apply(sessionId, input = {}) { const session = this._session(sessionId); const log = this.logs.get(session.id); const operation = input instanceof DesignOperation ? input : new DesignOperation({ ...input, sessionId: session.id, baseRevision: input.baseRevision || session.revision, clock: log.clock + 1 }); const previous = [...log.operations].reverse().find((entry) => entry.path === operation.path); const resolution = this.conflicts.resolve(previous, operation, input.conflictOptions); log.append(operation); if (resolution.winner.id === operation.id) session.apply(operation); this.presence.touch(operation.actor, { sessionId: session.id, path: operation.path }); this.events?.emit?.('css:design:operation', { operation, resolution }); return deepFreeze({ operation, resolution, revision: session.revision }); }
  createReview(input = {}) { const review = new DesignReview(input); this.reviews.set(review.id, review); return review.snapshot(); }
  review(id, actor, decision, reason) { const review = this.reviews.get(String(id)); if (!review) throw Object.assign(new Error('Design review not found.'), { code: 'CSS_DESIGN_REVIEW_MISSING' }); return review.decide(actor, decision, reason); }
  stateAt(sessionId, clock) { const session = this._session(sessionId); return this.timeTravel.reconstruct({}, this.logs.get(session.id).operations, clock); }
  close(sessionId) { const session = this._session(sessionId); return session.close(); }
  snapshot() { return deepFreeze({ sessions: [...this.sessions.values()].map((session) => session.snapshot()), presence: this.presence.snapshot(), comments: this.comments.list(), reviews: [...this.reviews.values()].map((review) => review.snapshot()) }); }
  _session(id) { const session = this.sessions.get(String(id)); if (!session) throw Object.assign(new Error('Collaborative design session not found.'), { code: 'CSS_DESIGN_SESSION_MISSING' }); return session; }
}
export default CollaborativeDesignManager;
