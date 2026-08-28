'use strict';

import crypto from 'node:crypto';
import { performance } from 'node:perf_hooks';

function entropyBytes(value) {
  if (!value) return 0;
  return Buffer.byteLength(String(value), 'utf8');
}

function fingerprint(value) {
  if (!value) return null;
  return crypto.createHash('sha256').update(String(value)).digest('hex').slice(0, 16);
}

export default class ConfigurationProbe {
  constructor({ configuration, institutional = {}, workflow = {} } = {}) {
    this.configuration = configuration || {};
    this.institutional = institutional || {};
    this.workflow = workflow || {};
  }

  async run({ report }) {
    const started = performance.now();
    const environment = process.env.NODE_ENV || 'development';
    const production = environment === 'production';
    const failures = [];
    const warnings = [];

    const identityDriver = String(
      process.env.FPL_IDENTITY_DRIVER
        || this.institutional.driver
        || this.institutional.identity?.driver
        || 'memory',
    ).toLowerCase();

    const workflowDriver = String(
      process.env.WORKFLOW_DRIVER
        || this.workflow.driver
        || this.workflow.persistence?.driver
        || 'memory',
    ).toLowerCase();

    if ((production || this.configuration.requireRawMongo) && identityDriver !== 'rawmongo') {
      failures.push('FPL identity driver must be rawmongo.');
    }

    if ((production || this.configuration.requireRawMongo) && workflowDriver !== 'rawmongo') {
      failures.push('Workflow driver must be rawmongo.');
    }

    if (
      this.configuration.requireProductionEnvironment
      && !this.configuration.acceptedEnvironments.includes(environment)
    ) {
      failures.push(`Environment [${environment}] is not an accepted commissioning environment.`);
    }

    const requireFlags = {
      FPL_REQUIRE_RAWNODE_HASH: process.env.FPL_REQUIRE_RAWNODE_HASH,
      FPL_REQUIRE_RAWNODE_AUTH: process.env.FPL_REQUIRE_RAWNODE_AUTH,
      FPL_REQUIRE_RAWNODE_ACCESS: process.env.FPL_REQUIRE_RAWNODE_ACCESS,
    };

    if (production) {
      for (const [name, value] of Object.entries(requireFlags)) {
        if (!/^(1|true|yes|on)$/i.test(String(value || ''))) {
          failures.push(`${name} must be enabled in production.`);
        }
      }
    }

    if (production && /^(1|true|yes|on)$/i.test(String(process.env.FPL_ALLOW_OWNER_BOOTSTRAP || ''))) {
      failures.push('Owner bootstrap must be disabled after the production owner exists.');
    }

    const secrets = {
      identityCsrf: process.env.FPL_IDENTITY_CSRF_SECRET || '',
      workflowCsrf: process.env.WORKFLOW_CSRF_SECRET || '',
      projection: process.env.FPL_PUBLIC_PROJECTION_SECRET || '',
      audit: process.env.SECURITY_AUDIT_CHAIN_KEY || '',
    };

    const secretEvidence = {};
    for (const [name, value] of Object.entries(secrets)) {
      const bytes = entropyBytes(value);
      secretEvidence[name] = { configured: Boolean(value), bytes, fingerprint: fingerprint(value) };

      if (production && bytes < this.configuration.secretMinimumBytes) {
        failures.push(
          `${name} secret must contain at least ${this.configuration.secretMinimumBytes} UTF-8 bytes.`,
        );
      }
    }

    const configuredSecrets = Object.values(secrets).filter(Boolean);
    if (new Set(configuredSecrets).size !== configuredSecrets.length) {
      failures.push('Cryptographic secrets must be purpose-specific and must not be reused.');
    }

    if (!production && (identityDriver === 'memory' || workflowDriver === 'memory')) {
      warnings.push('Memory persistence is active; restart durability cannot be proven.');
    }

    const evidence = {
      environment,
      identityDriver,
      workflowDriver,
      requireFlags,
      secretEvidence,
      warnings,
      contextModule: this.configuration.contextModule || null,
      applicationModule: this.configuration.applicationModule || null,
    };

    const durationMs = Math.round((performance.now() - started) * 100) / 100;

    if (failures.length) {
      return report.fail(
        'runtime.configuration',
        'Institutional production configuration',
        failures.join(' '),
        evidence,
        true,
        durationMs,
      );
    }

    if (warnings.length) {
      return report.warn(
        'runtime.configuration',
        'Institutional production configuration',
        warnings.join(' '),
        evidence,
        !production,
        durationMs,
      );
    }

    return report.pass(
      'runtime.configuration',
      'Institutional production configuration',
      'Identity, workflow, and cryptographic configuration satisfy the commissioning policy.',
      evidence,
      true,
      durationMs,
    );
  }
}
