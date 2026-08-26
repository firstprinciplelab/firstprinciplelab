'use strict';
import { SecurityExceptionDefinition } from '../../../src/security/operations-studio/contracts.js';
export default class LocalDevelopmentException extends SecurityExceptionDefinition {
  static id = 'local-development';
  static owner = 'rawnode-development';
  static reason = 'Bounded development-only deviation.';
  static scope = Object.freeze(['development']);
  static compensatingControls = Object.freeze(['loopback-only', 'no-production-data']);
  static createdAt = '2026-08-05T00:00:00.000Z';
  static expiresAt = '2026-12-31T23:59:59.000Z';
  static reviewAt = '2026-10-01T00:00:00.000Z';
  static reference = 'RAWNODE-SECURITY-DEV-001';
}
