'use strict';

// src/session/commit-coordinator.js
// Revision-aware response/session commit state machine. It replaces one-shot
// booleans with repeatable commits and preserves mutations made during I/O.

import { Buffer } from 'node:buffer';
import { SessionCommitError, SessionLateMutationError } from './errors.js';

export const SESSION_RESPONSE_COORDINATOR = Symbol.for('rawnode.session.responseCoordinator');

export class SessionCommitCoordinator {
  constructor(options = {}) {
    this.req = options.req;
    this.res = options.res;
    this.manager = options.manager;
    this.tracker = options.tracker;
    this.meta = options.meta;
    this.config = options.config;
    this.snapshot = options.snapshot;
    this.ensureId = options.ensureId;
    this.deriveMeta = options.deriveMeta;
    this.logger = options.logger || this.manager?.logger || console;

    this.state = 'idle';
    this.headersFinalized = false;
    this.responseFinished = false;
    this.responseClosed = false;
    this.endRequested = false;
    this.lastCommittedRevision = this.tracker.committedRevision?.() || 0;
    this.lastHeaderRevision = 0;
    this.commitTail = Promise.resolve();
    this.lastCommitResult = null;
    this.lastError = null;
    this._lateWarning = false;
    this._installed = false;
    this._originals = null;
    this._finishScheduled = false;
    this._responseTarget = null;
    this.headerBoundary = null;
  }

  requestContext() {
    return {
      req: this.req,
      request: this.req,
      secure: this.meta.secure === true,
    };
  }

  beforeMutation(operation = {}) {
    if (this.meta.readOnly === true) {
      throw new SessionLateMutationError('This session has been marked read-only.', {
        code: 'SESSION_READ_ONLY',
        details: { operation: operation.type, path: operation.path },
      });
    }

    const tooLateForCookie = this.headersFinalized && !this.manager.store;
    const fullyComplete = this.responseFinished && this.state === 'committed';
    if (!tooLateForCookie && !fullyComplete) return;

    const policy = this.config.commit?.lateMutation || 'warn';
    this.manager.metrics?.inc('late_mutation_total', 1, {
      mode: this.manager.store ? 'stateful' : 'stateless',
      policy,
    });
    if (policy === 'reject' || tooLateForCookie) {
      throw new SessionLateMutationError(
        tooLateForCookie
          ? 'Stateless session was mutated after response headers were sent; the change cannot be represented in the cookie.'
          : 'Session was mutated after its response commit completed.',
        { details: { operation: operation.type, path: operation.path, state: this.state } },
      );
    }
    if (policy === 'warn' && !this._lateWarning) {
      this._lateWarning = true;
      this.logger.warn?.('[session] session mutated after response commit boundary', {
        operation: operation.type,
        path: operation.path,
        state: this.state,
      });
    }
  }

  markExternalCommit(revision = this.tracker.revision?.() || 0, result = null) {
    this.tracker.markCommitted?.(revision);
    this.lastCommittedRevision = Math.max(this.lastCommittedRevision, Number(revision) || 0);
    this.lastCommitResult = result;
    this.meta.securitySensitive = false;
    this.meta.securityReason = null;
    return this;
  }

  finalizeHeaders(boundary = 'unknown') {
    if (this.headersFinalized) return this.lastHeaderResult || null;
    this.state = this.state === 'idle' ? 'headersFinalized' : this.state;
    const target = headerTarget(this.res);
    this.headerBoundary ||= Object.freeze({
      operation: String(boundary || 'unknown'),
      at: Date.now(),
      transportHeadersSent: target?.headersSent === true,
      wrapperHeadersSent: this.res?.headersSent === true,
    });
    if (!target || target.headersSent) { this.headersFinalized = true; return null; }

    // Snapshot may prune expired values. Do that before crossing the immutable
    // header boundary so stateless cleanup can still be serialized.
    const snapshot = this.snapshot();
    this.headersFinalized = true;
    this.lastHeaderRevision = this.tracker.revision?.() || 0;
    const shouldDestroy = this._shouldDestroy(snapshot);
    const context = this.requestContext();
    const cookies = [];

    if (shouldDestroy) {
      if (this.meta.hadCookie || this.meta.id || this.meta.invalidToken) {
        cookies.push(...this.manager.clearCookieHeaders(null, context));
      }
      this.lastHeaderResult = { action: 'clear', cookies: cookies.length };
      appendCookies(target, cookies);
      return this.lastHeaderResult;
    }

    if (this.manager.store) {
      const shouldInitialize = this.config.saveUninitialized
        || this.tracker.isDirty()
        || this.meta.forceSave
        || this.meta.forceCookie
        || this.meta.flashConsumed
        || snapshot.internalDirty
        || snapshot.hasPersistentInternal;
      if (!this.meta.id && shouldInitialize) this.ensureId();

      const shouldIssue = !!this.meta.id && (
        this.meta.newId
        || this.meta.regenerated
        || this.meta.shouldRekey
        || this.meta.forceCookie
        || this.config.rolling
      );
      if (shouldIssue) {
        const token = this.manager.tokenForStateful(this.meta.id, {
          ...this.meta.registryMeta,
          createdAt: this.meta.createdAt,
          absoluteExpiresAt: this.meta.absoluteExpiresAt,
        }, context);
        cookies.push(this.manager.cookieHeaderForToken(token, null, context));
      }
    } else {
      const shouldIssue = this.config.saveUninitialized
        || this.tracker.isDirty()
        || this.meta.flashConsumed
        || snapshot.internalDirty
        || snapshot.hasPersistentInternal
        || this.config.rolling
        || this.meta.shouldRekey
        || this.meta.forceSave
        || this.meta.forceCookie;
      if (shouldIssue) {
        const prepared = this.manager.prepareSession(snapshot.data);
        const token = this.manager.tokenForStateless(prepared.data, {
          ...this.meta.registryMeta,
          prepared,
          internal: snapshot.internal,
          createdAt: this.meta.createdAt,
          absoluteExpiresAt: this.meta.absoluteExpiresAt,
        }, context);
        cookies.push(this.manager.cookieHeaderForToken(token, null, context));
        this.manager.metrics?.observe('session_bytes', prepared.bytes, { mode: 'stateless' });
      }
    }

    if (this.meta.cookieNameUsed && this.meta.cookieNameUsed !== this.manager.cookieIdentity(context).name) {
      cookies.push(...this._migrationClearCookies(context));
    }

    const accepted = [];
    for (const cookie of cookies) {
      if (this._cookieAllowed(cookie)) accepted.push(cookie);
    }
    appendCookies(target, accepted);
    this.lastHeaderResult = { action: accepted.length ? 'set' : 'none', cookies: accepted.length };
    return this.lastHeaderResult;
  }

  _migrationClearCookies(context) {
    const identity = this.manager.cookieIdentity(context);
    return this.manager.clearCookieHeaders(null, context).filter((cookie) => {
      const name = decodeURIComponent(String(cookie).split('=', 1)[0]);
      return name !== identity.name;
    });
  }

  _cookieAllowed(cookie) {
    const bytes = Buffer.byteLength(String(cookie));
    const max = Number(this.config.maxCookieSize) || 3800;
    if (bytes <= max) return true;
    this.manager.metrics?.inc('cookie_oversized_total');
    this.manager.events?.dispatch?.('session:cookie_oversized', { bytes, max });
    const message = `[session] cookie too large (${bytes} bytes > maxCookieSize=${max}).`;
    if (this.config.strictCookieSize) throw new SessionCommitError(message, { code: 'SESSION_COOKIE_TOO_LARGE' });
    this.logger.warn?.(message);
    return false;
  }

  _shouldDestroy(snapshot) {
    return this.meta.destroyed === true
      || (this.config.destroyEmpty && snapshot.empty && !this.config.saveUninitialized);
  }

  commit(options = {}) {
    const work = async () => this._commit(options);
    const current = this.commitTail.catch(() => {}).then(work);
    this.commitTail = current;
    return current;
  }

  async _commit(options = {}) {
    const force = options.force === true;
    const direct = options.direct === true;
    const reason = options.reason || 'commit';
    const execute = () => this._commitDirect({ force, reason });
    if (direct || !this.manager.store) return execute();
    const snapshot = this.snapshot();
    const essential = this.tracker.isDirty()
      || this.meta.forceSave
      || this.meta.destroyed
      || this.meta.flashConsumed
      || snapshot.internalDirty;
    return this.manager.runCommit(execute, {
      kind: essential ? 'write' : 'touch',
      essential,
      bytes: snapshot.estimatedBytes || 0,
    });
  }

  async _commitDirect({ force, reason }) {
    this.state = 'committing';
    this.lastError = null;
    const maxPasses = Math.max(1, Number(this.config.commit?.maxPasses) || 3);
    let pass = 0;
    let result = null;

    try {
      await runHooks(this.meta.beforeCommit, {
        reason,
        pass: 1,
        session: this.tracker.proxy,
        meta: this.meta,
        coordinator: this,
      });

      while (pass++ < maxPasses) {
        const startRevision = this.tracker.revision?.() || 0;
        const startInternalVersion = Number(this.meta.internalVersion) || 0;
        const snapshot = this.snapshot();
        const shouldDestroy = this._shouldDestroy(snapshot);

        if (shouldDestroy) {
          const previousId = this.meta.id;
          const didDestroy = !!(previousId || this.meta.hadCookie || this.meta.destroyed);
          if (previousId) {
            await this.manager.destroy(previousId, {
              reason: this.meta.destroyReason || reason,
              meta: this.meta.registryMeta,
            });
          }
          this.meta.id = null;
          this.meta.version = null;
          this.meta.destroyedCommitted = true;
          result = { ok: true, destroyed: didDestroy, id: previousId || null };
          this.tracker.markCommitted?.(startRevision);
          this.lastCommittedRevision = Math.max(this.lastCommittedRevision, startRevision);
          if (didDestroy) {
            await runHooks(this.meta.onDestroy, {
              result,
              revision: startRevision,
              session: this.tracker.proxy,
              meta: this.meta,
              coordinator: this,
            });
          }
          break;
        }

        if (!this.manager.store) {
          // Stateless persistence happens synchronously at the header boundary.
          this.tracker.markCommitted?.(startRevision);
          this.lastCommittedRevision = Math.max(this.lastCommittedRevision, startRevision);
          this.meta.internalCommittedVersion = startInternalVersion;
          this.meta.flashConsumed = false;
          this.meta.forceSave = false;
          result = { ok: true, stateless: true, revision: startRevision };
          break;
        }

        const dirty = force
          || this.tracker.hasChangesSince?.(this.lastCommittedRevision)
          || this.meta.forceSave
          || this.meta.flashConsumed
          || snapshot.internalDirty;

        if (!this.meta.id && dirty) {
          if (this.headersFinalized) {
            throw new SessionLateMutationError('A new stateful session ID was required after response headers were sent.');
          }
          this.ensureId();
        }

        this.meta.registryMeta = {
          ...(this.meta.registryMeta || {}),
          ...(this.deriveMeta?.(snapshot.data) || {}),
        };

        if (dirty && this.meta.id) {
          const commitSnapshot = this.snapshot();
          const prepared = this.manager.prepareSession(commitSnapshot.data);
          result = await this.manager.saveSession(this.meta.id, prepared.data, this.manager.ttlMs(), {
            prepared,
            expectedVersion: this.meta.version,
            meta: this.meta.registryMeta,
            internal: commitSnapshot.internal,
            createdAt: this.meta.createdAt,
            absoluteExpiresAt: this.meta.absoluteExpiresAt,
            operations: this.tracker.operationsSince?.(this.lastCommittedRevision) || [],
          });
          if (result?.version != null) this.meta.version = result.version;
          this.meta.createdAt = result?.createdAt || this.meta.createdAt;
          this.meta.absoluteExpiresAt = result?.absoluteExpiresAt || this.meta.absoluteExpiresAt;
          this.meta.registryMeta = result?.meta || this.meta.registryMeta;
          this.meta.forceSave = false;
          this.meta.flashConsumed = false;
          this.meta.regenerated = false;
          this.meta.internalCommittedVersion = startInternalVersion;
          this.tracker.markCommitted?.(startRevision);
          this.lastCommittedRevision = Math.max(this.lastCommittedRevision, startRevision);
        } else if (this.meta.id && (this.config.rolling || this.config.resave || this.meta.forceTouch)) {
          result = await this.manager.touchSession(this.meta.id, this.manager.ttlMs(), this.meta.registryMeta);
          this.meta.forceTouch = false;
        } else {
          result = { ok: true, skipped: true, revision: startRevision };
          this.tracker.markCommitted?.(startRevision);
          this.lastCommittedRevision = Math.max(this.lastCommittedRevision, startRevision);
        }

        // A mutation may happen while the store write is awaiting I/O. Persist it
        // in another pass rather than silently marking it committed.
        if (!this.tracker.hasChangesSince?.(startRevision)
          && this.meta.internalVersion === this.meta.internalCommittedVersion) break;
      }

      if (pass > maxPasses
        && (this.tracker.isDirty() || this.meta.internalVersion !== this.meta.internalCommittedVersion)) {
        throw new SessionCommitError('Session continued mutating while it was being committed.', {
          code: 'SESSION_COMMIT_UNSTABLE',
          retryable: true,
          details: { maxPasses },
        });
      }

      this.state = 'committed';
      this.lastCommitResult = result;
      this.meta.securitySensitive = false;
      this.meta.securityReason = null;
      this.manager.metrics?.inc('commit_total', 1, { outcome: 'ok', reason });
      await runHooks(this.meta.afterCommit, {
        result,
        revision: this.lastCommittedRevision,
        session: this.tracker.proxy,
        meta: this.meta,
        coordinator: this,
      });
      return result;
    } catch (error) {
      this.state = 'retryableFailure';
      this.lastError = error;
      this.manager.metrics?.inc('commit_total', 1, { outcome: 'error', reason });
      const context = {
        error,
        revision: this.tracker.revision?.() || 0,
        session: this.tracker.proxy,
        meta: this.meta,
        coordinator: this,
      };
      if (error?.code === 'SESSION_CONFLICT') await runHooks(this.meta.onConflict, context, { isolate: true });
      await runHooks(this.meta.onCommitError, context, { isolate: true });
      throw error;
    }
  }

  installResponseHooks() {
    if (this._installed) return this;
    const response = responseTarget(this.res);
    if (!response) return this;

    const existing = response[SESSION_RESPONSE_COORDINATOR];
    if (existing && existing !== this) {
      // Duplicate installation for the same live request should share the one
      // coordinator. A coordinator from another request must never be reused.
      // RawNode pools its high-level Response wrapper, while the underlying
      // ServerResponse transport is request-owned; transport-first selection
      // below prevents cross-request session state from surviving the pool.
      if (existing.req === this.req && existing.responseFinished !== true && existing.responseClosed !== true) {
        return existing;
      }

      try { delete response[SESSION_RESPONSE_COORDINATOR]; } catch {}
    }
    Object.defineProperty(response, SESSION_RESPONSE_COORDINATOR, {
      value: this,
      configurable: true,
      enumerable: false,
    });
    this._installed = true;
    this._responseTarget = response;

    const originalWrite = typeof response.write === 'function' ? response.write : null;
    const originalWriteHead = typeof response.writeHead === 'function' ? response.writeHead : null;
    const originalFlushHeaders = typeof response.flushHeaders === 'function' ? response.flushHeaders : null;
    const originalEnd = typeof response.end === 'function' ? response.end : null;
    this._originals = { originalWrite, originalWriteHead, originalFlushHeaders, originalEnd };
    const coordinator = this;

    if (originalWrite) {
      response.write = function (...args) {
        coordinator.finalizeHeaders('write');
        return originalWrite.apply(this, args);
      };
    }
    if (originalWriteHead) {
      response.writeHead = function (...args) {
        coordinator.finalizeHeaders('writeHead');
        return originalWriteHead.apply(this, args);
      };
    }
    if (originalFlushHeaders) {
      response.flushHeaders = function (...args) {
        coordinator.finalizeHeaders('flushHeaders');
        return originalFlushHeaders.apply(this, args);
      };
    }
    if (originalEnd) {
      response.end = function (...args) {
        if (coordinator.endRequested) return this;
        coordinator.endRequested = true;

        // Stateful sessions may need durable persistence before the response
        // finishes. Stateless persistence *is* the Set-Cookie header itself, so
        // committing it first would clear the dirty revision before
        // finalizeHeaders() has a chance to serialize the new payload.
        if (coordinator.manager.store && coordinator._requiresBeforeEndCommit()) {
          coordinator._finishScheduled = true;
          const commitReason = coordinator.meta.securityReason || 'beforeEnd';
          void coordinator.commit({ reason: commitReason }).then(
            () => {
              coordinator.finalizeHeaders('end');
              originalEnd.apply(this, args);
            },
            (error) => {
              coordinator.logger.error?.('[session] beforeEnd commit failed', error);
              if (!this.headersSent) {
                try { this.statusCode = 500; } catch {}
              }
              try { originalEnd.apply(this, args); } catch {}
            },
          );
          return this;
        }

        coordinator.finalizeHeaders('end');
        return originalEnd.apply(this, args);
      };
    }

    once(response, 'finish', () => {
      coordinator.responseFinished = true;
      coordinator._scheduleFinishCommit('finish');
    });
    once(response, 'close', () => {
      coordinator.responseClosed = true;
      if (!coordinator.responseFinished && coordinator.config.commitOnClose) {
        coordinator._scheduleFinishCommit('close');
      }
    });
    return this;
  }

  _requiresBeforeEndCommit() {
    if (this.config.writeMode === 'beforeEnd') return true;
    return this.config.commit?.securitySensitiveBeforeEnd !== false
      && this.meta.securitySensitive === true;
  }

  _scheduleFinishCommit(reason) {
    if (this._finishScheduled) return;
    this._finishScheduled = true;
    if (this.config.writeMode === 'beforeEnd' && reason === 'finish') return;
    const snapshot = this.snapshot();
    const essential = this.tracker.isDirty()
      || this.meta.forceSave
      || this.meta.destroyed
      || this.meta.flashConsumed
      || snapshot.internalDirty;
    void this.manager.scheduleCommit(
      () => this.commit({ reason, direct: true }),
      { kind: essential ? 'write' : 'touch', essential, bytes: snapshot.estimatedBytes || 0 },
    ).catch((error) => this.logger.error?.('[session] deferred commit failed', error));
  }

  async wait() { return this.commitTail; }

  snapshotState() {
    return {
      state: this.state,
      headersFinalized: this.headersFinalized,
      responseFinished: this.responseFinished,
      responseClosed: this.responseClosed,
      lastCommittedRevision: this.lastCommittedRevision,
      currentRevision: this.tracker.revision?.() || 0,
      lastHeaderRevision: this.lastHeaderRevision,
      headerBoundary: this.headerBoundary,
      lastError: this.lastError ? { name: this.lastError.name, code: this.lastError.code, message: this.lastError.message } : null,
    };
  }
}

function responseTarget(res) {
  // RawNode's high-level Response object is pooled across requests. Session
  // lifecycle state must therefore be attached to the request-owned transport,
  // never to the pooled wrapper. This also captures direct raw writes.
  if (res?.raw && typeof res.raw.end === 'function') return res.raw;
  if (res && typeof res.end === 'function') return res;
  return res?.raw || res || null;
}
function headerTarget(res) {
  const target = responseTarget(res);
  if (target && typeof target.setHeader === 'function') return target;
  return res?.raw || res || null;
}
function appendCookies(response, cookies) {
  const values = (Array.isArray(cookies) ? cookies : [cookies]).filter(Boolean);
  if (!values.length || !response || typeof response.setHeader !== 'function') return false;
  const previous = response.getHeader?.('Set-Cookie');
  if (!previous) response.setHeader('Set-Cookie', values.length === 1 ? values[0] : values);
  else if (Array.isArray(previous)) response.setHeader('Set-Cookie', previous.concat(values));
  else response.setHeader('Set-Cookie', [previous, ...values]);
  return true;
}
function once(target, event, callback) {
  if (typeof target?.once === 'function') target.once(event, callback);
  else if (typeof target?.on === 'function') {
    const wrapped = (...args) => {
      target.off?.(event, wrapped);
      target.removeListener?.(event, wrapped);
      callback(...args);
    };
    target.on(event, wrapped);
  }
}
async function runHooks(hooks, ...args) {
  const options = args.at(-1);
  const isolate = options?.isolate === true;
  const list = Array.isArray(hooks) ? hooks : (typeof hooks === 'function' ? [hooks] : []);
  for (const hook of list) {
    try { await hook(...(isolate ? args.slice(0, -1) : args)); }
    catch (error) { if (!isolate) throw error; }
  }
}

export default SessionCommitCoordinator;
