'use strict';

import { Router, Route } from '#mvc';
import { ViewRegistryEngine } from '#rmvc/core/ViewRegistryEngine.js';
import { registerViews } from '#rmvc/views/index.js';
import { requireUser, requireRole } from '#rmvc/middleware/auth.js';
import { DashboardController } from '#rmvc/controllers/DashboardController.js';
import { ProjectController } from '#rmvc/controllers/ProjectController.js';
import { SettingsController } from '#rmvc/controllers/SettingsController.js';
import { DiagnosticsController } from '#rmvc/controllers/DiagnosticsController.js';

export function createRmvcRouter({ store, realtime = null, logger = console } = {}) {
  const engine = registerViews(new ViewRegistryEngine());
  const router = new Router(engine, '#app', {
    profile: 'production',
    mode: 'client',
    forceClient: true,
    autoStart: false,
    captureLinks: true,
    captureForms: true,
    preserveFocus: true,
    navigationTimeoutMs: 30_000,
    renderTimeoutMs: 15_000,
    maxRedirects: 8,
    duplicateRoutes: 'error',
    duplicateMiddleware: 'error',
    missingMiddleware: 'error',
    logger,
    radix: {
      maxRoutes: 10_000,
      maxDepth: 128,
      maxMatchSteps: 8_192,
      maxOptionalVariants: 16,
      cacheSize: 2_048,
    },
  });

  router.alias('auth', requireUser(store));
  router.alias('admin', requireRole(store, 'admin'));

  // Core Router middleware must throw resolver errors rather than calling
  // next(error), because its next(value) form is a control-flow return value.
  const bindProject = async (req, _res, next) => {
    const project = await store.resolveParam('project', req.params.project, {
      req,
      signal: req.signal,
    });
    req.models ||= Object.create(null);
    req.models.project = project;
    return next();
  };

  const dependencies = { store, router, engine, realtime, logger };
  const dashboard = new DashboardController(dependencies);
  const projects = new ProjectController(dependencies);
  const settings = new SettingsController(dependencies);
  const diagnostics = new DiagnosticsController(dependencies);
  const controllers = [dashboard, projects, settings, diagnostics];

  router.group({
    prefix: '/rmvc',
    name: 'rmvc.',
  }, () => {
    router.get('/', dashboard.index, {
      name: 'dashboard',
      title: 'Dashboard',
      prefetch: async () => {},
    });

    router.get('/projects', projects.index, {
      name: 'projects.index',
      middleware: ['auth'],
      title: 'Projects',
    });
    router.get('/projects/create', projects.create, {
      name: 'projects.create',
      middleware: ['auth'],
      title: 'Create project',
    });
    router.post('/projects', projects.store, {
      name: 'projects.store',
      middleware: ['auth'],
      title: 'Create project',
      timeoutMs: 30_000,
    });

    router.group({
      prefix: '/projects/:project',
      middleware: ['auth', bindProject],
      where: { project: /^[a-z0-9]+(?:-[a-z0-9]+)*$/i },
    }, () => {
      router.get('/', projects.show, {
        name: 'projects.show',
        title: 'Project details',
      });
      router.get('/edit', projects.edit, {
        name: 'projects.edit',
        title: 'Edit project',
      });
      router.post('/update', projects.update, {
        name: 'projects.update',
        title: 'Update project',
      });
      router.post('/delete', projects.destroy, {
        name: 'projects.destroy',
        title: 'Delete project',
      });
    });

    router.get('/settings', settings.index, {
      name: 'settings',
      middleware: ['auth'],
      title: 'Settings',
    });
    router.post('/settings', settings.update, {
      name: 'settings.update',
      middleware: ['auth'],
      title: 'Settings',
    });

    router.get('/diagnostics', diagnostics.index, {
      name: 'diagnostics',
      title: 'Diagnostics',
      middleware: ['auth', 'admin'],
    });

    // Explicit text response: Router commits a Text node, never interprets it
    // as HTML, which keeps response helpers safe by default.
    router.route(new Route({
      method: 'GET',
      path: '/health',
      name: 'health',
      handler: Route.text(() => 'RawNode RMVC: healthy'),
      meta: { title: 'Health' },
    }));
  });

  router.notFound(async (req, res) => {
    const node = await engine.render('rmvc.not-found', { path: req.path });
    return res.status(404).node(node);
  });

  router.errorBoundary(async (error, _req, res, context) => {
    const node = await engine.render('rmvc.error', {
      error,
      retry: context.retry,
    });
    return res.status(error?.status || 500).node(node);
  });

  router.freeze();

  return {
    router,
    engine,
    controllers,
    async close(reason = 'RMVC application closing') {
      router.unfreeze();
      await router.close(reason);
      await Promise.allSettled(controllers.map((controller) => controller.close(reason)));
    },
  };
}

export default createRmvcRouter;
