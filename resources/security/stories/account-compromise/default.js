'use strict';
import { SecurityStoryDefinition } from '../../../../src/security/operations-studio/contracts.js';
export default class AccountCompromiseStory extends SecurityStoryDefinition {
  static id = 'account-compromise:default';
  static target = 'account-compromise';
  static state = Object.freeze({ environment: 'testing' });
  static expected = Object.freeze({ ok: true });
}
