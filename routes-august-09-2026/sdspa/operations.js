'use strict';
import OperationsDashboardPage from '#app/Sdspa/Pages/OperationsDashboardPage.js';
import WorkspaceProjectPage from '#app/Sdspa/Pages/WorkspaceProjectPage.js';
export default function operationsSdspaRoutes(router) {
  router.get('/operations', OperationsDashboardPage, { sdspa: true, name: 'operations.dashboard', middleware: ['auth'] });
  router.get('/workspace/:projectId', WorkspaceProjectPage, { sdspa: true, name: 'workspace.project', middleware: ['auth'] });
}
