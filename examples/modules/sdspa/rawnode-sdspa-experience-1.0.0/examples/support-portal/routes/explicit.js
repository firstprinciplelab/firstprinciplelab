'use strict';

import { Router } from '#Router';
import OverviewPage from '#app/Sdspa/Pages/Support/OverviewPage.js';
import TicketsPage from '#app/Sdspa/Pages/Support/TicketsPage.js';
import SettingsPage from '#app/Sdspa/Pages/Support/SettingsPage.js';

Router.sdspaGroup('support', {
  prefix: '/support',
  name: 'support.',
}, (router) => {
  router.sdspa('/', OverviewPage).name('overview');
  router.sdspa('/tickets', TicketsPage).name('tickets');
  router.sdspa('/settings', SettingsPage).name('settings');
});

export default Router;
