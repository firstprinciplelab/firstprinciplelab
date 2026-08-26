'use strict';
import { SecurityControlDefinition } from '../../../src/security/operations-studio/contracts.js';
export default class AuthenticationSecurityControl extends SecurityControlDefinition {
  static id = 'identity.authentication';
  static title = 'Authenticated identities';
  static family = 'identity';
  static severity = 'critical';
  static capabilities = Object.freeze(['auth', 'access', 'session']);
  static evidence = Object.freeze(['auth.health', 'session.security']);
}
