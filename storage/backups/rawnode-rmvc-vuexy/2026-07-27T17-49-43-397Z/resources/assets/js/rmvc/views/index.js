'use strict';

import { dashboardView } from './dashboard.js';
import { projectsIndexView } from './projects/index.js';
import { projectShowView } from './projects/show.js';
import { projectFormView } from './projects/form.js';
import { settingsView } from './settings.js';
import { diagnosticsView } from './diagnostics.js';
import { notFoundView } from './notFound.js';
import { errorView } from './error.js';

export function registerViews(engine) {
  return engine.registerMany({
    'rmvc.dashboard': dashboardView,
    'rmvc.projects.index': projectsIndexView,
    'rmvc.projects.show': projectShowView,
    'rmvc.projects.form': projectFormView,
    'rmvc.settings': settingsView,
    'rmvc.diagnostics': diagnosticsView,
    'rmvc.not-found': notFoundView,
    'rmvc.error': errorView,
  });
}

export default registerViews;
