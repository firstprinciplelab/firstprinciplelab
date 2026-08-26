'use strict';

import { authId } from '../../contracts/authenticatable.js';
import { DeviceRegistry } from '../devices/DeviceRegistry.js';
import { AuthChallengeManager } from '../challenges/AuthChallengeManager.js';
import { deepFreeze } from '../support.js';

export class TrustedDeviceManager {
  constructor(options = {}) {
    this.ownsDevices = options.ownsDevices ?? !options.devices;
    this.ownsChallenges = options.ownsChallenges ?? !options.challenges;
    this.devices = options.devices || new DeviceRegistry(options);
    this.challenges = options.challenges || new AuthChallengeManager(options);
    this.trustTtl = options.trustTtl || '30d';
    this.requireAssurance = Number(options.requireAssurance ?? 2);
    this.audit = options.audit || null;
  }

  async challenge(user, deviceId, options = {}) {
    const userId = authId(user);
    if (userId == null) throw new TypeError('Trusted-device challenge requires a user identifier.');
    return await this.challenges.issue('trusted-device', userId, {
      ...options,
      methods: options.methods || ['mfa'],
      requiredAssurance: options.requiredAssurance ?? this.requireAssurance,
      context: { deviceId: String(deviceId), fingerprint: options.fingerprint || null },
    });
  }

  async confirm(user, deviceId, token, options = {}) {
    const userId = String(authId(user) ?? '');
    if (!userId) return deepFreeze({ ok: false, reason: 'user_missing' });
    if (Number(options.assuranceLevel || 0) < this.requireAssurance) return deepFreeze({ ok: false, reason: 'assurance_insufficient' });
    const consumed = await this.challenges.consume('trusted-device', token);
    if (!consumed.ok || consumed.subjectId !== userId) return deepFreeze({ ok: false, reason: consumed.reason || 'subject_mismatch' });
    const expectedDevice = consumed.metadata?.context?.deviceId;
    if (expectedDevice && expectedDevice !== String(deviceId)) return deepFreeze({ ok: false, reason: 'device_mismatch' });
    let device = await this.devices.find(deviceId);
    if (!device) device = await this.devices.register(user, { deviceId, tenantId: options.tenantId, label: options.label, fingerprint: options.fingerprint, assuranceLevel: options.assuranceLevel });
    device = await this.devices.trust(deviceId, { ttl: options.ttl || this.trustTtl });
    await this.audit?.record?.('auth:device:trusted', { userId, deviceId: String(deviceId), tenantId: options.tenantId || null });
    return deepFreeze({ ok: true, device });
  }

  async validate(user, deviceId, options = {}) {
    const device = await this.devices.find(deviceId);
    const userId = String(authId(user) ?? '');
    if (!device || device.userId !== userId || device.revokedAt) return deepFreeze({ ok: false, reason: 'device_invalid', device });
    const trusted = await this.devices.isTrusted(deviceId);
    if (!trusted) return deepFreeze({ ok: false, reason: 'trust_expired', device });
    if (options.fingerprint && device.fingerprint && device.fingerprint !== options.fingerprint) return deepFreeze({ ok: false, reason: 'fingerprint_mismatch', device });
    await this.devices.touch(deviceId, options);
    return deepFreeze({ ok: true, device, assuranceLevel: Math.max(1, Number(device.assuranceLevel || 1)) });
  }

  revoke(deviceId, reason = 'revoked') { return this.devices.revoke(deviceId, reason); }
  revokeForUser(user, reason = 'user_devices_revoked') { return this.devices.listForUser(user).then((items) => Promise.all(items.map((item) => this.devices.revoke(item.deviceId, reason)))); }
  async health() { return { ok: true, devices: await this.devices.health(), challenges: await this.challenges.health() }; }
  async close() { if (this.ownsDevices) await this.devices.close?.(); if (this.ownsChallenges) await this.challenges.close?.(); }
}
export default TrustedDeviceManager;
