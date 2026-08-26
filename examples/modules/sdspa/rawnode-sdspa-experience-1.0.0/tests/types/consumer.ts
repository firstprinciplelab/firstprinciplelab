import {
  SdspaApplicationDefinition,
  SdspaPageDefinition,
  SdspaShellDefinition,
  defineSdspaApplication,
  defineSdspaPage,
  defineSdspaShell,
  type SdspaPageContext,
} from '#sdspa';
import type { SdspaFluentRouter } from '#sdspa/router';

const application = defineSdspaApplication({
  id: 'app',
  basePath: '/app',
  shell: 'app',
  data: async (context: SdspaPageContext) => ({
    path: context.path,
    current: context.routeIs('app.*'),
  }),
});

const shell = defineSdspaShell({
  id: 'app',
  view: 'layouts.app',
  target: '#rn-layout',
  pageTarget: '#app',
  compatibilityKey: 'rawnode.app',
});

const page = defineSdspaPage({
  id: 'app.overview',
  application: application.id,
  path: '/overview',
  view: 'app.overview',
  title: 'Overview',
  authorize: async (context) => Boolean(context.user),
  data: async (context) => ({ routeName: context.routeName }),
});

class ReportsPage extends SdspaPageDefinition {
  static application = 'app';
  static path = '/reports';
  static view = 'app.reports';
  static title = 'Reports';
}

function register(router: SdspaFluentRouter): void {
  router
    .sdspa('/overview', 'app.overview')
    .application('app')
    .title('Overview')
    .description('Application overview')
    .name('app.overview');

  router.sdspa('/reports', ReportsPage).name('app.reports');
}

void register;
void application;
void shell;
void page;
void SdspaApplicationDefinition;
void SdspaShellDefinition;
