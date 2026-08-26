'use strict';

import { SdspaApplicationDefinition } from '#sdspa';

export default class TenantConsoleApplication extends SdspaApplicationDefinition {
  static id = 'tenant-console';
  static basePath = '/tenants';
  static shell = 'tenant-console';
  static routeNamePrefix = 'tenants';
  static middleware = ['web', 'auth', 'tenant'];
  static security = { sameOrigin: true };

  static authorize(context) {
    return Boolean(context.user && context.tenant);
  }

  static async data(context) {
    return {
      tenant: context.tenant,
      currentUser: context.user,
    };
  }

  static async menu(context) {
    const tenantId = context.params.tenantId || context.tenant?.id;
    return [
      {
        label: 'Overview',
        href: context.urlFor('tenants.overview', { tenantId }),
      },
      {
        label: 'Members',
        href: context.urlFor('tenants.members', { tenantId }),
      },
    ];
  }
}
