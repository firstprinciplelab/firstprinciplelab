

'use strict';

import { createHmac, timingSafeEqual } from 'node:crypto';
import { challengeId, receiptId, auditId } from '../Support/ids.js';
import { canonicalJson, digest } from '../Support/canonical.js';
import { StepUpRequiredError } from '../Errors/OnboardingErrors.js';

const FACTORS = new Set(['passkey', 'mfa']);

function verificationSucceeded(value) {
  if (value === true) return true;
  if (!value || value === false) return false;
  if (value.ok === true || value.verified === true || value.authenticated === true) return true;
  if (typeof value.isAuthenticated === 'function') return value.isAuthenticated();
  const status = String(value.status || value.result?.status || '').toLowerCase();
  return ['authenticated', 'verified', 'success', 'ok'].includes(status);
}

function credentialId(value) {
  return value?.credentialId || value?.factorId || value?.credential?.credentialId
    || value?.verified?.credentialId || value?.metadata?.credentialId
    || value?.principal?.metadata?.credentialId || null;
}

export class StepUpService {
  constructor(options = {}) {
    this.repository = options.repository;
    this.passkeys = options.passkeys;
    this.mfa = options.mfa;
    this.secret = Buffer.from(String(options.secret || ''));
    this.ttlMs = Math.max(60_000, Number(options.ttlMs) || 10 * 60_000);
    this.receiptTtlMs = Math.max(60_000, Number(options.receiptTtlMs) || 10 * 60_000);
    this.clock = options.clock || Date;
    if (this.secret.length < 32) throw new TypeError('Step-up receipt secret must contain at least 32 bytes.');
  }

  async begin(input = {}, actor = {}) {
    const now = this.clock.now();
    const factor = String(input.factor || 'passkey');
    if (!FACTORS.has(factor)) throw new StepUpRequiredError(`Unsupported step-up factor '${factor}'.`);
    const record = {
      id: challengeId(), actorId: actor.id,
      sessionId: String(input.sessionId || actor.sessionId || ''),
      organizationId: String(actor.organizationId || ''),
      action: String(input.action || ''), subjectId: String(input.subjectId || ''),
      subjectRevision: String(input.subjectRevision || ''),
      factor, status: 'PENDING',
      createdAt: new Date(now).toISOString(),
      expiresAt: new Date(now + this.ttlMs).toISOString(), version: 1,
    };
    if (!record.action || !record.subjectId || !record.subjectRevision || !record.sessionId || !record.organizationId) {
      throw new StepUpRequiredError('Step-up requires an organization, action, subject, revision, and active session.');
    }
    await this.repository.createChallenge(record);
    const context = { actor, challenge: record, options: { tenantId: actor.organizationId } };
    const factorOptions = record.factor === 'mfa'
      ? await this.mfa.challenge(context)
      : await this.passkeys.authenticationOptions(context);
    return { challenge: record, options: factorOptions };
  }

  async verify(input = {}, actor = {}) {
    const challenge = await this.repository.findChallenge(input.challengeId);
    if (!challenge || challenge.status !== 'PENDING' || Date.parse(challenge.expiresAt) <= this.clock.now()) {
      throw new StepUpRequiredError('Step-up challenge is absent, consumed, or expired.');
    }
    if (challenge.actorId !== actor.id
      || challenge.sessionId !== String(input.sessionId || actor.sessionId || '')
      || String(challenge.organizationId || '') !== String(actor.organizationId || '')) {
      throw new StepUpRequiredError('Step-up challenge belongs to a different actor, session, or organization.');
    }
    const context = {
      actor, challenge, response: input.response || {},
      factorChallengeId: input.factorChallengeId || input.response?.challengeId,
      options: { tenantId: actor.organizationId },
    };
    const verification = challenge.factor === 'mfa'
      ? await this.mfa.verifyChallenge(context)
      : await this.passkeys.verifyAuthentication(context);
    if (!verificationSucceeded(verification)) throw new StepUpRequiredError('Step-up factor verification failed.');

    const receipt = this.createReceipt(challenge, verification);
    await this.repository.transaction(async (repo) => {
      await repo.consumeChallenge(challenge.id, challenge.version);
      await repo.upsertReceipt(this.alias(challenge), receipt);
      await repo.appendAudit({
        id: auditId(), action: 'STEP_UP_VERIFIED', actorId: actor.id,
        organizationId: actor.organizationId, resourceType: 'step-up-receipt',
        resourceId: receipt.id, createdAt: new Date(this.clock.now()).toISOString(),
        details: { factor: challenge.factor, action: challenge.action, subjectRevision: challenge.subjectRevision },
      });
    });
    return receipt;
  }

  createReceipt(challenge, verification = {}) {
    const now = this.clock.now();
    const payload = {
      id: receiptId(), actorId: challenge.actorId, sessionId: challenge.sessionId,
      organizationId: challenge.organizationId, action: challenge.action,
      subjectId: challenge.subjectId, subjectRevision: challenge.subjectRevision,
      factor: challenge.factor, verifiedCredentialId: credentialId(verification),
      assurance: verification.assurance || verification.result?.assurance
        || verification.principal?.assurance || null,
      issuedAt: new Date(now).toISOString(),
      expiresAt: new Date(now + this.receiptTtlMs).toISOString(),
    };
    return Object.freeze({ ...payload, proof: this.sign(payload) });
  }

  async assert(input = {}, actor = {}) {
    const expected = {
      actorId: actor.id,
      sessionId: input.sessionId || actor.sessionId,
      organizationId: actor.organizationId,
      action: input.action,
      subjectId: input.subjectId,
      subjectRevision: input.subjectRevision,
    };
    const receipt = await this.repository.findReceipt(this.alias(expected));
    if (!receipt || Date.parse(receipt.expiresAt) <= this.clock.now() || !this.verifyReceipt(receipt)) throw new StepUpRequiredError();
    for (const key of ['actorId', 'sessionId', 'organizationId', 'action', 'subjectId', 'subjectRevision']) {
      if (String(receipt[key] || '') !== String(expected[key] || '')) throw new StepUpRequiredError();
    }
    return receipt;
  }

  alias(value) {
    return digest([
      value.actorId, value.sessionId, value.organizationId,
      value.action, value.subjectId, value.subjectRevision,
    ].join('|'));
  }
  sign(payload) { return createHmac('sha256', this.secret).update(canonicalJson(payload)).digest('base64url'); }
  verifyReceipt(receipt) {
    const { proof, alias, _id, ...payload } = receipt;
    const expected = Buffer.from(this.sign(payload));
    const supplied = Buffer.from(String(proof || ''));
    return expected.length === supplied.length && timingSafeEqual(expected, supplied);
  }
}

export default StepUpService;
