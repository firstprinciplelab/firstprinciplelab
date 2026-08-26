'use strict';

import { deepFreeze } from '../support/safe.js';

/** Framework control catalog. These mappings are evidence labels, not claims of certification. */
export const SECURITY_CONTROLS = deepFreeze({
  'RN-IDENTITY-01': { family: 'identity', title: 'Authenticated principal resolution', capabilities: ['auth'] },
  'RN-AUTHZ-01': { family: 'authorization', title: 'Default-deny authorization decisions', capabilities: ['access'] },
  'RN-TOKEN-01': { family: 'tokens', title: 'Strict token verification and revocation', capabilities: ['jwt'] },
  'RN-SESSION-01': { family: 'sessions', title: 'Hardened sessions, cookies, CSRF, and revocation', capabilities: ['session'] },
  'RN-CRYPTO-01': { family: 'cryptography', title: 'Bounded password KDF and key separation', capabilities: ['hash'] },
  'RN-HTTP-01': { family: 'http', title: 'HTTP security headers, limits, proxy, and origin policy', capabilities: ['http'] },
  'RN-REALTIME-01': { family: 'realtime', title: 'Origin, handshake, frame, and peer admission', capabilities: ['websocket', 'tcp', 'udp', 'unified'] },
  'RN-INPUT-01': { family: 'input', title: 'Bounded validation and dangerous-key rejection', capabilities: ['validator'] },
  'RN-OUTPUT-01': { family: 'output', title: 'Trusted rendering and URL policy', capabilities: ['view'] },
  'RN-CONFIG-01': { family: 'configuration', title: 'Signed runtime configuration and secret redaction', capabilities: ['config', 'dotenv'] },
  'RN-AUDIT-01': { family: 'audit', title: 'Redacted, tamper-evident security event delivery', capabilities: ['logger', 'events'] },
  'RN-STORAGE-01': { family: 'storage', title: 'Filesystem confinement and database operation bounds', capabilities: ['fs', 'rawmongo'] },
  'RN-ABUSE-01': { family: 'abuse', title: 'Cross-protocol admission and resource budgets', capabilities: ['security'] },
  'RN-INCIDENT-01': { family: 'incident-response', title: 'Coordinated revocation, containment, and quarantine', capabilities: ['security', 'jwt', 'session', 'access'] },
  'RN-TENANT-01': { family: 'tenancy', title: 'Tenant-context isolation across policy and state', capabilities: ['security'] },
  'RN-SUPPLY-01': { family: 'supply-chain', title: 'Zero-dependency and manifest integrity checks', capabilities: ['console', 'config'] },
});

export class SecurityControlCatalog {
  constructor(controls = SECURITY_CONTROLS) { this.controls = new Map(Object.entries(controls)); }
  get(id) { return this.controls.get(String(id)) || null; }
  list() { return [...this.controls.entries()].map(([id, value]) => ({ id, ...value })); }
  evidence(capabilityReport = {}) {
    return this.list().map((control) => {
      const probes = control.capabilities.map((id) => capabilityReport.byId?.[id]).filter(Boolean);
      return {
        ...control,
        status: probes.length && probes.every((probe) => probe.ok !== false && probe.ready !== false) ? 'satisfied' : probes.length ? 'partial' : 'unknown',
        evidence: probes.map((probe) => ({ capability: probe.id, ok: probe.ok, ready: probe.ready, checkedAt: probe.checkedAt })),
      };
    });
  }
}

export default SecurityControlCatalog;
