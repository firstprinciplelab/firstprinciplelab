'use strict';

import { SdspaPageDefinition } from '#sdspa';

export default class MembersPage extends SdspaPageDefinition {
  static id = 'tenant-console.members';
  static application = 'tenant-console';
  static path = '/tenants/:tenantId/members';
  static routeName = 'tenants.members';
  static view = 'sdspa.pages.tenant.members';
  static title = 'Members';
  static authorize = 'tenant.members.view';

  static async data(context) {
    const repository = context.resolve('tenant.members');
    return {
      members: await repository?.list?.(context.tenant, {
        signal: context.signal,
      }) ?? [],
    };
  }
}
