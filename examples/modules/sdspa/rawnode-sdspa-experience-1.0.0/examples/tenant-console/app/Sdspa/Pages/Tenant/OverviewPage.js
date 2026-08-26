'use strict';

import { SdspaPageDefinition } from '#sdspa';

export default class OverviewPage extends SdspaPageDefinition {
  static id = 'tenant-console.overview';
  static application = 'tenant-console';
  static path = '/tenants/:tenantId/overview';
  static routeName = 'tenants.overview';
  static view = 'sdspa.pages.tenant.overview';
  static title = ({ tenant }) => `${tenant?.name || 'Tenant'} Overview`;
  static authorize = 'tenant.dashboard.view';

  static assets = [{
    id: 'tenant-overview-css',
    type: 'style',
    url: '/assets/css/tenant-overview.css',
    scope: 'page',
    required: true,
    critical: true,
    blocking: true,
  }];

  static modules = [{
    id: 'tenant-overview',
    specifier: '#sdspa-app/modules/tenant-overview',
    scope: 'page',
    required: true,
    mount: 'mount',
    unmount: 'unmount',
  }];

  static async data(context) {
    context.throwIfAborted();
    const repository = context.resolve('tenant.analytics');
    return {
      metrics: await repository?.overview?.(context.tenant, {
        signal: context.signal,
      }) ?? {},
    };
  }
}
