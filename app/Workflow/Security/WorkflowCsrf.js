'use strict';

import { createHmac, timingSafeEqual } from 'node:crypto';
import {
  WorkflowConfigurationError,
  WorkflowCsrfError,
} from '../Errors/WorkflowErrors.js';

export class WorkflowCsrf {
  constructor(options = {}) {
    this.secret = String(options.secret || '');
    this.ttlMs = Math.max(
      60_000,
      Number(options.ttlMs) || 2 * 60 * 60 * 1000,
    );
    this.production = options.production === true;

    if (this.production && this.secret.length < 32) {
      throw new WorkflowConfigurationError(
        'WORKFLOW_CSRF_SECRET must contain at least 32 characters in production.',
        { code: 'WORKFLOW_CSRF_SECRET_REQUIRED' },
      );
    }
  }

  issue(actor, instanceId, version, now = Date.now()) {
    const payload = `${actor.id}|${instanceId}|${version}|${now}`;
    const signature = this.sign(payload);
    return Buffer.from(`${payload}|${signature}`).toString('base64url');
  }

  verify(token, actor, instanceId, version, now = Date.now()) {
    if (!token) throw new WorkflowCsrfError();

    let decoded;
    try {
      decoded = Buffer
        .from(String(token), 'base64url')
        .toString('utf8');
    } catch {
      throw new WorkflowCsrfError();
    }

    const parts = decoded.split('|');
    if (parts.length !== 5) throw new WorkflowCsrfError();

    const [
      actorId,
      tokenInstance,
      tokenVersion,
      issuedAt,
      supplied,
    ] = parts;

    const payload = parts.slice(0, 4).join('|');
    const expected = this.sign(payload);

    if (
      !safeEqual(expected, supplied)
      || actorId !== String(actor.id)
      || tokenInstance !== String(instanceId)
      || Number(tokenVersion) !== Number(version)
      || now - Number(issuedAt) > this.ttlMs
      || Number(issuedAt) > now + 60_000
    ) {
      throw new WorkflowCsrfError();
    }

    return true;
  }

  sign(payload) {
    const secret =
      this.secret
      || 'development-only-first-principle-lab-workflow-csrf';

    return createHmac('sha256', secret)
      .update(payload)
      .digest('base64url');
  }
}

function safeEqual(a, b) {
  const left = Buffer.from(String(a));
  const right = Buffer.from(String(b));

  return left.length === right.length
    && timingSafeEqual(left, right);
}

export default WorkflowCsrf;
