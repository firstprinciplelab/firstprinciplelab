'use strict';

import { HelperContributor } from '../../../src/helpers/core/HelperContributor.js';

export default class ApplicationHelpers extends HelperContributor {
  static owner = 'application';
  static version = '1.0.0';

  definitions() {
    return [
      this.define('money', (_execution, cents, currency = 'USD', locale = 'en') => (
        new Intl.NumberFormat(locale, { style: 'currency', currency })
          .format(Number(cents || 0) / 100)
      ), {
        kind: 'pure',
        scope: 'global',
        targets: ['server', 'view', 'browser', 'worker', 'console'],
        sideEffects: ['none'],
        hotPath: true,
        tags: ['application', 'formatting'],
        description: 'Format an integer minor-unit monetary amount.',
      }),
      this.define('currentOrganization', (execution) => (
        execution.context?.tenant
        ?? execution.context?.tenantId
        ?? null
      ), {
        kind: 'contextual',
        scope: 'tenant',
        targets: ['server', 'view', 'console'],
        tags: ['application', 'tenant'],
      }),
    ];
  }
}
