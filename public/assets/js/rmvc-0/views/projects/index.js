'use strict';

import { el, icon, money, date } from '#rmvc/core/dom.js';

export function projectsIndexView({ projects = [], query = '' } = {}) {
  const root = el('section', { dataset: { view: 'rmvc.projects.index' } },
    el('div', { class: 'd-flex flex-wrap align-items-center justify-content-between gap-3 mb-6' },
      el('div', {},
        el('h4', { class: 'mb-1' }, 'Projects'),
        el('p', { class: 'mb-0 text-body-secondary' }, 'ActiveRecord-style models backed by the enterprise Store cache.'),
      ),
      el('a', { href: '/rmvc/projects/create', class: 'btn btn-primary', dataset: { rmvcLink: '1' } }, icon('plus', 'me-2'), 'Create project'),
    ),

    el('div', { class: 'card' },
      el('div', { class: 'card-header border-bottom' },
        el('div', { class: 'row g-3 align-items-center' },
          el('div', { class: 'col-md-7' },
            el('label', { class: 'form-label', for: 'project-search' }, 'Search loaded projects'),
            el('div', { class: 'input-group' },
              el('span', { class: 'input-group-text' }, icon('search')),
              el('input', {
                id: 'project-search',
                type: 'search',
                class: 'form-control',
                value: query,
                placeholder: 'Name, owner, or status',
                autocomplete: 'off',
                dataset: { projectSearch: '1' },
              }),
            ),
          ),
          el('div', { class: 'col-md-5 text-md-end' },
            el('span', { class: 'badge bg-label-primary', dataset: { filteredCount: '1' } }, `${projects.length} projects`),
          ),
        ),
      ),

      el('div', { class: 'table-responsive' },
        el('table', { class: 'table table-hover rmvc-table mb-0' },
          el('thead', {},
            el('tr', {},
              el('th', {}, 'Project'),
              el('th', {}, 'Owner'),
              el('th', {}, 'Status'),
              el('th', {}, 'Budget'),
              el('th', {}, 'Due'),
              el('th', { class: 'text-end' }, 'Actions'),
            ),
          ),
          el('tbody', { dataset: { projectRows: '1' } }),
        ),
      ),

      el('div', { class: 'rmvc-empty d-none', dataset: { projectEmpty: '1' } },
        el('div', {},
          icon('folder-off', 'icon-48px text-body-secondary mb-3'),
          el('h5', {}, 'No matching projects'),
          el('p', { class: 'text-body-secondary' }, 'Change the search term or create a new project.'),
        ),
      ),
    ),
  );

  return root;
}

export function renderProjectRows(target, projects = []) {
  const rows = projects.map((project) => el('tr', { dataset: { projectId: project.id } },
    el('td', {},
      el('div', { class: 'd-flex align-items-center gap-3' },
        el('span', { class: 'avatar avatar-sm rounded bg-label-primary' }, icon('folder', 'icon-20px')),
        el('div', {},
          el('a', {
            href: `/rmvc/projects/${encodeURIComponent(project.slug)}`,
            class: 'fw-medium text-heading',
            dataset: { rmvcLink: '1' },
          }, project.name),
          el('div', { class: 'small text-body-secondary text-truncate', style: { maxWidth: '340px' } }, project.description || 'No description'),
        ),
      ),
    ),
    el('td', {}, project.owner || '—'),
    el('td', {}, el('span', { class: `badge bg-label-${statusTone(project.status)}` }, project.status || 'planning')),
    el('td', {}, money(project.budget, project.currency || 'USD')),
    el('td', {}, date(project.due_at)),
    el('td', { class: 'text-end' },
      el('div', { class: 'dropdown' },
        el('button', {
          type: 'button',
          class: 'btn btn-sm btn-icon btn-text-secondary rounded-pill dropdown-toggle hide-arrow',
          'data-bs-toggle': 'dropdown',
          'aria-label': `Actions for ${project.name}`,
        }, icon('dots-vertical')),
        el('div', { class: 'dropdown-menu dropdown-menu-end' },
          el('a', { href: `/rmvc/projects/${encodeURIComponent(project.slug)}`, class: 'dropdown-item', dataset: { rmvcLink: '1' } }, icon('eye', 'me-2'), 'View'),
          el('a', { href: `/rmvc/projects/${encodeURIComponent(project.slug)}/edit`, class: 'dropdown-item', dataset: { rmvcLink: '1' } }, icon('edit', 'me-2'), 'Edit'),
          el('button', {
            type: 'button',
            class: 'dropdown-item text-danger',
            dataset: { deleteProject: project.slug },
          }, icon('trash', 'me-2'), 'Delete'),
        ),
      ),
    ),
  ));

  target.replaceChildren(...rows);
  return rows.length;
}

function statusTone(status) {
  if (status === 'active') return 'success';
  if (status === 'paused') return 'warning';
  if (status === 'completed') return 'info';
  return 'secondary';
}

export default projectsIndexView;
