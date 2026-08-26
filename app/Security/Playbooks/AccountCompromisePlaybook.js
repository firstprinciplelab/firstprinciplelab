'use strict';
import { SecurityPlaybookDefinition } from '../../../src/security/operations-studio/contracts.js';
export default class AccountCompromisePlaybook extends SecurityPlaybookDefinition {
  static id = 'account-compromise';
  static title = 'Account compromise response';
  static severity = 'critical';
  static triggers = Object.freeze(['security.identity.compromise']);
  static steps = Object.freeze([
    Object.freeze({ id: 'inspect', operation: 'security.posture.inspect', input: Object.freeze({}) }),
    Object.freeze({ id: 'quarantine', operation: 'security.quarantine.add', input: Object.freeze({ reason: 'account-compromise' }) }),
  ]);
}
