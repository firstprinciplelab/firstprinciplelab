'use strict';

import { Controller } from '#mvc';
import { signal, computed, effect, batch, untrack } from '#reactivity';
import { listen } from '#rmvc/core/dom.js';
import { Project } from '#rmvc/models/Project.js';

export class DashboardController extends Controller {
  constructor(dependencies = {}) {
    super({ actionTimeoutMs: 20_000, ...dependencies });

    this.share({
      applicationName: 'RawNode Reactive MVC',
    });

    this.beforeEach(({ action }) => {
      this.logger?.debug?.(`[DashboardController] ${action}`);
    });
  }

  async index(ctx) {
    const projects = signal(await this._loadProjects(ctx.signal));
    const refreshing = signal(false);

    const stats = computed(() => {
      const rows = projects();
      const active = rows.filter((project) => project.status === 'active');
      const progress = rows.length
        ? Math.round(rows.reduce((sum, project) => sum + (Number(project.progress) || 0), 0) / rows.length)
        : 0;
      return {
        projects: rows.length,
        active: active.length,
        averageProgress: progress,
        budget: rows.reduce((sum, project) => sum + (Number(project.budget) || 0), 0),
      };
    });

    const root = await ctx.render('rmvc.dashboard', {
      stats: stats(),
      recent: projects().slice(0, 5).map((project) => project.toJSON()),
    });

    const stopMetrics = effect(() => {
      const value = stats();
      setText(root, 'projects', value.projects);
      setText(root, 'active', value.active);
      setText(root, 'averageProgress', `${value.averageProgress}%`);
      setText(root, 'budget', new Intl.NumberFormat(undefined, {
        style: 'currency',
        currency: 'USD',
        maximumFractionDigits: 0,
      }).format(value.budget));
      untrack(() => {
        const current = Number(this.store.get('projectCount', 0)) || 0;
        if (current !== value.projects) this.store.set('projectCount', value.projects);
      });
    });
    ctx.onCleanup(stopMetrics);

    const refreshButton = root.querySelector('[data-action="refresh-dashboard"]');
    const refresh = async () => {
      if (refreshing()) return;
      refreshing.set(true);
      refreshButton?.setAttribute('disabled', '');
      try {
        const next = await this._loadProjects(ctx.signal, true);
        batch(() => projects.set(next));
        ctx.toast('Dashboard data refreshed.', 'success');
      } finally {
        refreshing.set(false);
        refreshButton?.removeAttribute('disabled');
      }
    };
    ctx.onCleanup(listen(refreshButton, 'click', () => void refresh()));
  }

  async _loadProjects(signal, force = false) {
    return Project.query()
      .orderBy('updated_at', 'desc')
      .limit(100)
      .get({
        signal,
        cache: true,
        force,
        ttlMs: 5 * 60 * 1000,
      });
  }
}

function setText(root, key, value) {
  const target = root.querySelector(`[data-metric="${key}"]`);
  if (target) target.textContent = String(value);
}

export default DashboardController;


