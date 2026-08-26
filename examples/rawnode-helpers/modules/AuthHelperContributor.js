'use strict';

import { HelperContributor } from '../../src/helpers/core/HelperContributor.js';

/** Example of keeping auth behavior in rawnode-auth while exposing tiny helpers. */
export default class AuthHelperContributor extends HelperContributor {
  static owner = 'rawnode-auth';
  static priority = 100;

  definitions() {
    return [
      this.define('authGuard', (execution, name = null) => {
        const auth = execution.requireService('auth');
        return name == null ? auth : auth.guard?.(name) ?? auth;
      }, {
        kind: 'service',
        scope: 'invocation',
        targets: ['server', 'console'],
        capabilities: ['auth'],
        tags: ['auth', 'module'],
      }),
    ];
  }
}
