'use strict';
import { SecurityBaselineDefinition } from '../../../src/security/operations-studio/contracts.js';
export default class ProductionSecurityBaseline extends SecurityBaselineDefinition {
  static id = 'production';
  static version = '1.0.0';
  static environment = 'production';
  static profile = 'production';
  static rules = Object.freeze([
    Object.freeze({
      id: 'production.security-enabled',
      path: 'runtime.enabled',
      operator: 'equals',
      expected: true,
      severity: 'critical',
      remediation: 'Enable RawNode Security in production.',
      control: 'security.runtime.enabled',
    }),
  ]);
}
