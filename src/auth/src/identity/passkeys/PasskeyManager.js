'use strict';

import { randomBytes } from 'node:crypto';
import { authId } from '../../contracts/authenticatable.js';
import { OneTimeCredentialStore } from '../stores/OneTimeCredentialStore.js';
import { AuthPrincipal } from '../principal/AuthPrincipal.js';
import { AuthenticationResult } from '../results/AuthenticationResult.js';
import { AuthenticationStatus } from '../results/AuthenticationStatus.js';
import { deepFreeze } from '../support.js';
import { WebAuthnVerifier } from './WebAuthnVerifier.js';
import { PasskeyRepository } from './PasskeyRepository.js';

export class PasskeyManager {
  constructor(options = {}) {
    this.enabled = options.enabled === true;
    this.rpId = String(options.rpId || 'localhost');
    this.rpName = String(options.rpName || 'RawNode');
    this.origins = Object.freeze([...(options.origins || [])]);
    this.challengeTtl = options.challengeTtl || '5m';
    this.userVerification = options.userVerification || 'preferred';
    this.attestation = options.attestation || 'none';
    this.ownsChallenges = options.ownsChallenges ?? !options.challenges;
    this.ownsRepository = options.ownsRepository ?? !options.repository;
    this.ownsVerifier = options.ownsVerifier ?? !options.verifier;
    this.challenges = options.challenges || new OneTimeCredentialStore({ store: options.atomicStore, ownsStore: false, hasher: options.hasher, prefix: 'auth:passkey:challenge:', ttl: this.challengeTtl });
    this.repository = options.repository || new PasskeyRepository(options);
    this.verifier = options.verifier || new WebAuthnVerifier({ rpId: this.rpId, origins: this.origins, requireUserVerification: this.userVerification === 'required', algorithms: options.algorithms });
    this.providerResolver = options.providerResolver || (() => options.provider || null);
    this.audit = options.audit || null;
    this.metrics = options.metrics || null;
  }

  async registrationOptions(user, options = {}) {
    this._assertEnabled();
    const userId = authId(user) ?? options.userId;
    if (userId == null) throw new TypeError('Passkey registration requires a user identifier.');
    const challenge = randomBytes(32).toString('base64url');
    const record = await this.challenges.issue('passkey-registration', String(userId), { token: challenge, ttl: options.ttl || this.challengeTtl, metadata: { tenantId: options.tenantId || null, rpId: this.rpId, origins: this.origins } });
    const exclude = await this.repository.listForUser(user);
    return deepFreeze({
      challenge,
      rp: { id: this.rpId, name: this.rpName },
      user: { id: Buffer.from(String(userId)).toString('base64url'), name: String(options.username || user?.email || user?.username || userId), displayName: String(options.displayName || user?.name || options.username || userId) },
      pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -8 }, { type: 'public-key', alg: -257 }],
      timeout: Number(options.timeout ?? 60_000),
      attestation: options.attestation || this.attestation,
      authenticatorSelection: { residentKey: options.residentKey || 'preferred', userVerification: options.userVerification || this.userVerification },
      excludeCredentials: exclude.map((entry) => ({ type: 'public-key', id: entry.credentialId, transports: entry.transports })),
      extensions: options.extensions || {},
      challengeId: record.id,
    });
  }

  async verifyRegistration(user, response, options = {}) {
    this._assertEnabled();
    const challengeValue = options.challengeValue || response.challenge || clientDataChallenge(response.clientDataJSON);
    const challenge = await this.challenges.consume('passkey-registration', `${options.challengeId || response.challengeId}|${challengeValue}`);
    if (!challenge.ok) return AuthenticationResult.failure(AuthenticationStatus.CREDENTIALS_INVALID, { reason: `passkey_challenge_${challenge.reason}`, code: 'AUTH_PASSKEY_CHALLENGE_INVALID' });
    const expectedUserId = String(authId(user) ?? options.userId ?? '');
    if (challenge.subjectId !== expectedUserId) return AuthenticationResult.failure(AuthenticationStatus.CREDENTIALS_INVALID, { reason: 'passkey_user_mismatch', code: 'AUTH_PASSKEY_USER_MISMATCH' });
    const verified = this.verifier.verifyRegistration(response, { challenge: challengeValue, rpId: this.rpId, origins: this.origins, requireUserVerification: this.userVerification === 'required', allowAttestationCertificates: options.allowAttestationCertificates, allowedAttestationFormats: options.allowedAttestationFormats });
    const credential = await this.repository.create(user, verified, options);
    await this.audit?.record?.('auth:passkey:registered', { userId: expectedUserId, credentialId: credential.credentialId, tenantId: options.tenantId || null });
    this.metrics?.inc?.('passkey_registered_total');
    return deepFreeze({ ok: true, credential, verified });
  }

  async authenticationOptions(options = {}) {
    this._assertEnabled();
    const challenge = randomBytes(32).toString('base64url');
    const userId = options.user ? authId(options.user) : options.userId;
    const record = await this.challenges.issue('passkey-authentication', userId == null ? '*' : String(userId), { token: challenge, ttl: options.ttl || this.challengeTtl, metadata: { tenantId: options.tenantId || null, rpId: this.rpId, origins: this.origins } });
    const credentials = userId == null ? [] : await this.repository.listForUser(userId);
    return deepFreeze({ challenge, timeout: Number(options.timeout ?? 60_000), rpId: this.rpId, userVerification: options.userVerification || this.userVerification, allowCredentials: credentials.map((entry) => ({ type: 'public-key', id: entry.credentialId, transports: entry.transports })), challengeId: record.id });
  }

  async authenticate(response, options = {}) {
    this._assertEnabled();
    const challengeValue = options.challengeValue || response.challenge || clientDataChallenge(response.response?.clientDataJSON || response.clientDataJSON);
    const challenge = await this.challenges.consume('passkey-authentication', `${options.challengeId || response.challengeId}|${challengeValue}`);
    if (!challenge.ok) return AuthenticationResult.failure(AuthenticationStatus.CREDENTIALS_INVALID, { reason: `passkey_challenge_${challenge.reason}`, code: 'AUTH_PASSKEY_CHALLENGE_INVALID' });
    const credentialId = String(response.id || response.rawId || response.credentialId || '');
    const credential = await this.repository.find(credentialId);
    if (!credential || credential.revokedAt) return AuthenticationResult.failure(AuthenticationStatus.CREDENTIALS_INVALID, { reason: 'passkey_unknown', code: 'AUTH_PASSKEY_UNKNOWN' });
    if (challenge.subjectId !== '*' && challenge.subjectId !== credential.userId) return AuthenticationResult.failure(AuthenticationStatus.CREDENTIALS_INVALID, { reason: 'passkey_user_mismatch', code: 'AUTH_PASSKEY_USER_MISMATCH' });
    const verified = this.verifier.verifyAuthentication(response.response || response, credential, { challenge: challengeValue, rpId: this.rpId, origins: this.origins, requireUserVerification: this.userVerification === 'required' });
    await this.repository.updateCounter(credentialId, verified.signCount, verified);
    const provider = await this.providerResolver(options.provider || null, options);
    const user = await provider?.retrieveById?.(credential.userId, options);
    if (!user) return AuthenticationResult.failure(AuthenticationStatus.CREDENTIALS_INVALID, { reason: 'passkey_user_missing', code: 'AUTH_PASSKEY_USER_MISSING' });
    const principal = AuthPrincipal.fromUser(user, { guard: options.guard || 'web', mechanism: 'passkey', methods: ['passkey'], assurance: verified.userVerified ? 'phishing-resistant' : 'single-factor', tenantId: credential.tenantId || options.tenantId, deviceId: options.deviceId, metadata: { credentialId } });
    await this.audit?.record?.('auth:passkey:authenticated', { userId: credential.userId, credentialId, tenantId: principal.tenantId });
    this.metrics?.inc?.('passkey_authenticated_total', { verified: verified.userVerified ? 'true' : 'false' });
    return AuthenticationResult.authenticated(principal, { guard: principal.guard, mechanism: 'passkey', metadata: { credentialId, verified } });
  }

  _assertEnabled() { if (!this.enabled) throw Object.assign(new Error('Passkeys are disabled.'), { code: 'AUTH_PASSKEYS_DISABLED', status: 503 }); }
  async health() { const repository = await this.repository.health(); return { ok: !this.enabled || repository.ok, enabled: this.enabled, rpId: this.rpId, origins: [...this.origins], repository }; }
  async close() { if (this.ownsRepository) await this.repository.close?.(); if (this.ownsChallenges) await this.challenges.close?.(); if (this.ownsVerifier) await this.verifier.close?.(); }
}
function clientDataChallenge(value) {
  try {
    const data = JSON.parse(Buffer.from(String(value || ''), 'base64url').toString('utf8'));
    return String(data.challenge || '');
  } catch { return ''; }
}
export default PasskeyManager;
