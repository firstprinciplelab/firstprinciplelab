'use strict';

import { EnvironmentVariableContract } from './EnvironmentVariableContract.js';
import { EnvironmentStudioValidationError } from '../errors/EnvironmentStudioError.js';
import { digest, stableValue } from '../support/index.js';

const PREFIX_RE = /^[A-Z][A-Z0-9_]*_$/;
const COVERAGE_MODES = new Set(['partial', 'complete']);

export class EnvironmentModuleDefinition {
  static id = null;
  static version = '1.0.0';
  static prefix = null;
  static fragment = null;
  static owner = null;

  /**
   * `partial` means the definition documents a useful subset of the module's
   * variables. Undeclared keys sharing its prefix remain visible as unmodeled
   * coverage, but are not treated as unknown-variable failures.
   *
   * `complete` means the definition is authoritative for its prefix. Any
   * undeclared key sharing that prefix is an unknown variable.
   */
  static coverage = 'partial';

  static variables = Object.freeze({});
  static policies = Object.freeze({});

  static describe() {
    const id = String(this.id || this.name || '').trim();
    const prefix = String(this.prefix || '').trim();
    const coverage = String(this.coverage || 'partial').trim().toLowerCase();

    if (!id) {
      throw new EnvironmentStudioValidationError(
        'EnvironmentModuleDefinition requires a stable id.',
      );
    }

    if (prefix && !PREFIX_RE.test(prefix)) {
      throw new EnvironmentStudioValidationError(
        `Invalid environment prefix [${prefix}].`,
      );
    }

    if (!COVERAGE_MODES.has(coverage)) {
      throw new EnvironmentStudioValidationError(
        `Unsupported environment module coverage [${coverage}].`,
      );
    }

    const variables = {};

    for (const [key, rule] of Object.entries(this.variables || {})) {
      if (prefix && !key.startsWith(prefix)) {
        throw new EnvironmentStudioValidationError(
          `[${key}] is not owned by prefix [${prefix}].`,
        );
      }

      variables[key] = new EnvironmentVariableContract(key, rule).toJSON();
    }

    const descriptor = {
      kind: 'environment-module',
      id,
      version: String(this.version || '1.0.0'),
      prefix,
      fragment: String(this.fragment || `${id}.env`),
      owner: String(this.owner || id),
      coverage,
      variables,
      policies: stableValue(this.policies || {}),
    };

    return Object.freeze({
      ...descriptor,
      fingerprint: digest(descriptor),
    });
  }
}

export default EnvironmentModuleDefinition;
