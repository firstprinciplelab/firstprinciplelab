'use strict';

import { EnvironmentVariableContract } from './EnvironmentVariableContract.js';
import { EnvironmentStudioValidationError } from '../errors/EnvironmentStudioError.js';
import { digest, stableValue } from '../support/index.js';

const PREFIX_RE = /^[A-Z][A-Z0-9_]*_$/;

export class EnvironmentModuleDefinition {
  static id = null;
  static version = '1.0.0';
  static prefix = null;
  static fragment = null;
  static owner = null;
  static variables = Object.freeze({});
  static policies = Object.freeze({});

  static describe() {
    const id = String(this.id || this.name || '').trim();
    const prefix = String(this.prefix || '').trim();
    if (!id) throw new EnvironmentStudioValidationError('EnvironmentModuleDefinition requires a stable id.');
    if (prefix && !PREFIX_RE.test(prefix)) throw new EnvironmentStudioValidationError(`Invalid environment prefix [${prefix}].`);
    const variables = {};
    for (const [key, rule] of Object.entries(this.variables || {})) {
      if (prefix && !key.startsWith(prefix)) throw new EnvironmentStudioValidationError(`[${key}] is not owned by prefix [${prefix}].`);
      variables[key] = new EnvironmentVariableContract(key, rule).toJSON();
    }
    const descriptor = {
      kind: 'environment-module',
      id,
      version: String(this.version || '1.0.0'),
      prefix,
      fragment: String(this.fragment || `${id}.env`),
      owner: String(this.owner || id),
      variables,
      policies: stableValue(this.policies || {}),
    };
    return Object.freeze({ ...descriptor, fingerprint: digest(descriptor) });
  }
}

export default EnvironmentModuleDefinition;
