'use strict';

import { Controller, ModelValidationError } from '#mvc';
import { signal, computed, effect, untrack } from '#reactivity';
import { formObject, listen } from '#rmvc/core/dom.js';
import { Project } from '#rmvc/models/Project.js';
import { renderProjectRows } from '#rmvc/views/projects/index.js';

export class ProjectController extends Controller {
  constructor(dependencies = {}) {
    super({
      actionTimeoutMs: 30_000,
      middlewareTimeoutMs: 10_000,
      ...dependencies,
    });


    this.afterEach(({ action }) => {
      this.logger?.debug?.(`[ProjectController] completed ${action}`);
    });
  }

  async index(ctx) {
    const projects = signal(await Project.query().orderBy('name').limit(500).get({
      signal: ctx.signal,
      cache: true,
      ttlMs: 5 * 60 * 1000,
    }));
    const query = signal(String(ctx.query.q || ''));

    const filtered = computed(() => {
      const needle = query().trim().toLowerCase();
      if (!needle) return projects();
      return projects().filter((project) => {
        const haystack = [project.name, project.owner, project.status, project.description]
          .map((value) => String(value || '').toLowerCase())
          .join(' ');
        return haystack.includes(needle);
      });
    });

    const root = await ctx.render('rmvc.projects.index', {
      projects: projects().map((project) => project.toJSON()),
      query: query(),
    });

    const rows = root.querySelector('[data-project-rows]');
    const empty = root.querySelector('[data-project-empty]');
    const count = root.querySelector('[data-filtered-count]');

    const stopRows = effect(() => {
      const values = filtered().map((project) => project.toJSON());
      const length = renderProjectRows(rows, values);
      empty?.classList.toggle('d-none', length > 0);
      rows?.closest('table')?.classList.toggle('d-none', length === 0);
      if (count) count.textContent = `${length} project${length === 1 ? '' : 's'}`;
      untrack(() => {
        const projectCount = projects().length;
        const current = Number(this.store.get('projectCount', 0)) || 0;
        if (current !== projectCount) this.store.set('projectCount', projectCount);
      });
    });
    ctx.onCleanup(stopRows);

    const search = root.querySelector('[data-project-search]');
    ctx.onCleanup(listen(search, 'input', (event) => query.set(event.target.value)));

    const onAction = async (event) => {
      const button = event.target.closest?.('[data-delete-project]');
      if (!button) return;
      const slug = button.dataset.deleteProject;
      const project = await Project.findByRouteKey(slug, { signal: ctx.signal });
      if (!project) return;
      if (!confirm(`Delete ${project.name}?`)) return;

      button.setAttribute('disabled', '');
      try {
        await project.delete({ signal: ctx.signal, optimistic: true, idempotencyKey: crypto.randomUUID() });
        projects.set((current) => current.filter((item) => item.id() !== project.id()));
        ctx.toast(`${project.name} deleted.`, 'success');
      } catch (error) {
        button.removeAttribute('disabled');
        throw error;
      }
    };
    ctx.onCleanup(listen(root, 'click', (event) => void onAction(event)));
  }

  async show(ctx) {
    const project = this._boundProject(ctx);
    this.store.module('projects')?.select(project);
    await ctx.render('rmvc.projects.show', { project });
  }

  async create(ctx) {
    await ctx.render('rmvc.projects.form', {
      mode: 'create',
      project: Project.make(),
      errors: this.store.get('errors', {}),
    });
    ctx.clearFlash();
  }

  async store(ctx) {
    const input = normalizeProjectInput(formObject(await ctx.req.formData()));
    const project = Project.make(input);

    try {
      await project.save({
        signal: ctx.signal,
        retries: 2,
        idempotencyKey: crypto.randomUUID(),
      });
    } catch (error) {
      if (error instanceof ModelValidationError || error?.status === 422) {
        ctx.flashErrors(error.errors || error.payload?.errors || {});
        ctx.flashOld(input);
        ctx.res.status(422);
        await ctx.render('rmvc.projects.form', {
          mode: 'create',
          project,
          errors: error.errors || error.payload?.errors || {},
        });
        return;
      }
      throw error;
    }

    this.store.set('projectCount', this.store.get('projectCount', 0) + 1);
    ctx.toast(`${project.name} created.`, 'success');
    ctx.redirect(this.router.url('rmvc.projects.show', { project }));
  }

  async edit(ctx) {
    const project = this._boundProject(ctx);
    await ctx.render('rmvc.projects.form', {
      mode: 'edit',
      project,
      errors: this.store.get('errors', {}),
    });
    ctx.clearFlash();
  }

  async update(ctx) {
    const project = this._boundProject(ctx);
    const updateUrl = Project.showUrl(ctx.params.project);
    const input = normalizeProjectInput(formObject(await ctx.req.formData()));
    project.fill(input);

    try {
      await project.save({
        signal: ctx.signal,
        onlyDirty: true,
        url: updateUrl,
        retries: 2,
        idempotencyKey: crypto.randomUUID(),
      });
    } catch (error) {
      if (error instanceof ModelValidationError || error?.status === 422) {
        ctx.res.status(422);
        await ctx.render('rmvc.projects.form', {
          mode: 'edit',
          project,
          errors: error.errors || error.payload?.errors || {},
        });
        return;
      }
      throw error;
    }

    ctx.toast(`${project.name} updated.`, 'success');
    ctx.redirect(this.router.url('rmvc.projects.show', { project }));
  }

  async destroy(ctx) {
    const project = this._boundProject(ctx);
    await project.delete({ signal: ctx.signal, optimistic: true, idempotencyKey: crypto.randomUUID() });
    this.store.set('projectCount', Math.max(0, this.store.get('projectCount', 0) - 1));
    ctx.toast(`${project.name} deleted.`, 'success');
    ctx.redirect(this.router.url('rmvc.projects.index'));
  }

  _boundProject(ctx) {
    const project = ctx.req?.models?.project;
    if (!project) throw this.abort(404, 'Project not found.', { routeKey: ctx.params.project });
    return project;
  }
}

function normalizeProjectInput(input) {
  const normalized = { ...input };
  normalized.progress = Number(input.progress || 0);
  normalized.budget = Number(input.budget || 0);
  normalized.active = input.active !== 'false';
  if (input.due_at) normalized.due_at = new Date(`${input.due_at}T00:00:00.000Z`);
  return normalized;
}

export default ProjectController;


