'use strict';

import { Router } from '#Router';
import OverviewPage from '#app/Sdspa/Pages/Tenant/OverviewPage.js';
import MembersPage from '#app/Sdspa/Pages/Tenant/MembersPage.js';

Router.sdspaGroup('tenant-console', {
  prefix: '/tenants/:tenantId',
  name: 'tenants.',
  middleware: ['auth', 'tenant'],
}, (router) => {
  router.sdspa('/overview', OverviewPage).name('overview');
  router.sdspa('/members', MembersPage).name('members');
});

export default Router;
