'use strict';

import { performance } from 'node:perf_hooks';

async function callFirst(target, candidates, variants) {
  for (const name of candidates) {
    if (typeof target?.[name] !== 'function') continue;

    for (const arguments_ of variants) {
      try {
        const value = await target[name](...arguments_);
        if (value !== undefined) return { method: name, value };
      } catch {
        // Try another supported argument shape.
      }
    }
  }

  return { method: null, value: undefined };
}

function runtimeCandidates(runtime) {
  return [
    runtime?.identity,
    runtime?.identityService,
    runtime?.services?.identity,
    runtime?.repository,
    runtime?.identityRepository,
  ].filter(Boolean);
}

export default class IdentityProbe {
  constructor({ ownerEmail = '' } = {}) {
    this.ownerEmail = String(ownerEmail || '').trim().toLowerCase();
  }

  async run({ report, runtime }) {
    const started = performance.now();

    if (!this.ownerEmail) {
      return report.blocked(
        'identity.owner',
        'Institutional owner identity',
        'FPL_COMMISSIONING_OWNER_EMAIL is required to prove the real institutional owner.',
        null,
        true,
        Math.round((performance.now() - started) * 100) / 100,
      );
    }

    const candidates = runtimeCandidates(runtime);
    if (!candidates.length) {
      return report.blocked(
        'identity.owner',
        'Institutional owner identity',
        'The commissioned runtime does not expose an identity service or repository.',
        null,
        true,
        Math.round((performance.now() - started) * 100) / 100,
      );
    }

    let account = null;
    let accountMethod = null;

    for (const target of candidates) {
      const result = await callFirst(target, [
        'findAccountByEmail',
        'getAccountByEmail',
        'accountByEmail',
        'findByEmail',
      ], [
        [this.ownerEmail],
        [{ email: this.ownerEmail }],
      ]);

      if (result.value) {
        account = result.value;
        accountMethod = result.method;
        break;
      }
    }

    if (!account) {
      return report.fail(
        'identity.owner',
        'Institutional owner identity',
        'The configured owner account was not found.',
        { emailFingerprint: this.ownerEmail.replace(/(^.).+(@.*$)/, '$1***$2') },
        true,
        Math.round((performance.now() - started) * 100) / 100,
      );
    }

    let memberships = [];
    let membershipMethod = null;

    for (const target of candidates) {
      const result = await callFirst(target, [
        'membershipsForAccount',
        'listMembershipsForAccount',
        'findMembershipsByAccountId',
        'membershipsForUser',
      ], [
        [account.id || account.accountId || account._id],
        [{ accountId: account.id || account.accountId || account._id }],
      ]);

      if (Array.isArray(result.value)) {
        memberships = result.value;
        membershipMethod = result.method;
        break;
      }
    }

    const activeMemberships = memberships.filter(
      (membership) => !membership.status || String(membership.status).toUpperCase() === 'ACTIVE',
    );

    const evidence = {
      accountMethod,
      accountId: String(account.id || account.accountId || account._id || 'unknown'),
      accountStatus: account.status || null,
      membershipMethod,
      activeMemberships: activeMemberships.length,
      roles: [...new Set(activeMemberships.flatMap((membership) => membership.roles || []))],
    };

    const durationMs = Math.round((performance.now() - started) * 100) / 100;

    if (!activeMemberships.length) {
      return report.fail(
        'identity.owner',
        'Institutional owner identity',
        'The owner account exists but has no active institutional organization membership.',
        evidence,
        true,
        durationMs,
      );
    }

    return report.pass(
      'identity.owner',
      'Institutional owner identity',
      'The real owner account and active organization membership are durable and resolvable.',
      evidence,
      true,
      durationMs,
    );
  }
}
