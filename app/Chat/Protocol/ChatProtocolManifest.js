'use strict';

import {
  CHAT_PROTOCOL_FINGERPRINT,
  CHAT_PROTOCOL_MANIFEST,
  CHAT_PROTOCOL_NAMESPACE,
  CHAT_PROTOCOL_ROUTES,
  CHAT_PROTOCOL_VERSION,
} from './ChatProtocolContract.js';

export default class ChatProtocolManifest {
  constructor(options = {}) {
    this.routeManager = options.routeManager || null;
    this.strict = options.strict === true;
    this.lastVerification = null;
  }
  manifest() { return CHAT_PROTOCOL_MANIFEST; }
  fingerprint() { return CHAT_PROTOCOL_FINGERPRINT; }
  version() { return CHAT_PROTOCOL_VERSION; }
  verify() {
    const actual = this.routeManager?.list?.({ protocol: 'ws' }) || [];
    const expectedNames = new Set(CHAT_PROTOCOL_ROUTES.map((route) => route.name));
    const actualRoutes = actual.filter((route) => {
      const namespace = route?.matcher?.namespace || route?.namespace || null;
      return namespace === CHAT_PROTOCOL_NAMESPACE && expectedNames.has(route.name);
    });
    const actualNames = new Set(actualRoutes.map((route) => route.name));
    const missing = [...expectedNames].filter((name) => !actualNames.has(name));
    const mismatches = [];
    for (const expected of CHAT_PROTOCOL_ROUTES) {
      const route = actualRoutes.find((entry) => entry.name === expected.name);
      if (!route) continue;
      const event = route?.matcher?.event || route?.event || null;
      const maximum = Number(route?.maxPayloadBytes || route?.limits?.maxPayloadBytes || 0) || null;
      if (event && event !== expected.event) mismatches.push({ name: expected.name, field: 'event', expected: expected.event, actual: event });
      if (maximum && maximum !== expected.maxPayloadBytes) mismatches.push({ name: expected.name, field: 'maxPayloadBytes', expected: expected.maxPayloadBytes, actual: maximum });
    }
    const ok = missing.length === 0 && mismatches.length === 0;
    this.lastVerification = Object.freeze({
      ok, strict: this.strict, protocolVersion: CHAT_PROTOCOL_VERSION,
      fingerprint: CHAT_PROTOCOL_FINGERPRINT, expected: expectedNames.size,
      actual: actualRoutes.length, missing: Object.freeze(missing),
      mismatches: Object.freeze(mismatches), at: Date.now(),
    });
    if (!ok && this.strict) {
      const error = new Error('RawNode Chat protocol contract does not match the compiled WebSocket route graph.');
      error.name = 'ChatProtocolMismatchError';
      error.code = 'CHAT_PROTOCOL_MISMATCH';
      error.details = this.lastVerification;
      throw error;
    }
    return this.lastVerification;
  }
  snapshot() {
    return Object.freeze({ manifest: CHAT_PROTOCOL_MANIFEST, verification: this.lastVerification || this.verify(), at: Date.now() });
  }
}
