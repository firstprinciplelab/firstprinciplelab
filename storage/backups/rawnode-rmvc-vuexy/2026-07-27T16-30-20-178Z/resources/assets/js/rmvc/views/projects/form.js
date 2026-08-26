'use strict';

import { el, icon } from '#rmvc/core/dom.js';

export function projectFormView({ project = null, errors = {}, mode = 'create' } = {}) {
  const value = project?.toJSON?.({ hidden: [] }) || project || {};
  const editing = mode === 'edit';
  const action = editing
    ? `/rmvc/projects/${encodeURIComponent(value.slug)}/update`
    : '/rmvc/projects';

  const root = el('section', { dataset: { view: `rmvc.projects.${mode}` } },
    el('div', { class: 'd-flex flex-wrap align-items-center justify-content-between gap-3 mb-6' },
      el('div', {},
        el('h4', { class: 'mb-1' }, editing ? `Edit ${value.name}` : 'Create project'),
        el('p', { class: 'mb-0 text-body-secondary' }, 'The browser Router captures this form and dispatches it through a controller action.'),
      ),
      el('a', { href: editing ? `/rmvc/projects/${encodeURIComponent(value.slug)}` : '/rmvc/projects', class: 'btn btn-label-secondary', dataset: { rmvcLink: '1' } }, icon('arrow-left', 'me-2'), 'Cancel'),
    ),

    el('form', {
      action,
      method: 'post',
      class: 'card',
      dataset: { projectForm: '1' },
    },
      el('div', { class: 'card-header' }, el('h5', { class: 'mb-0' }, 'Project details')),
      el('div', { class: 'card-body' },
        el('div', { class: 'row g-5' },
          field('name', 'Project name', value.name, errors.name, { required: true, col: 'col-md-8' }),
          field('slug', 'Slug', value.slug, errors.slug, { required: true, col: 'col-md-4', pattern: '[A-Za-z0-9]+(?:-[A-Za-z0-9]+)*' }),
          field('owner', 'Owner', value.owner, errors.owner, { col: 'col-md-6' }),
          selectField('status', 'Status', value.status || 'planning', ['planning', 'active', 'paused', 'completed'], { col: 'col-md-3' }),
          field('progress', 'Progress (%)', value.progress ?? 0, errors.progress, { type: 'number', min: 0, max: 100, col: 'col-md-3' }),
          field('budget', 'Budget', value.budget ?? 0, errors.budget, { type: 'number', min: 0, step: '0.01', col: 'col-md-4' }),
          selectField('currency', 'Currency', value.currency || 'USD', ['USD', 'EUR', 'GBP', 'RWF'], { col: 'col-md-4' }),
          field('due_at', 'Due date', dateInputValue(value.due_at), errors.due_at, { type: 'date', col: 'col-md-4' }),
          el('div', { class: 'col-12' },
            el('label', { class: 'form-label', for: 'project-description' }, 'Description'),
            el('textarea', {
              id: 'project-description',
              name: 'description',
              class: 'form-control',
              rows: 5,
              placeholder: 'What does this project deliver?',
            }, value.description || ''),
          ),
        ),
      ),
      el('div', { class: 'card-footer d-flex justify-content-end gap-2' },
        el('a', { href: '/rmvc/projects', class: 'btn btn-label-secondary', dataset: { rmvcLink: '1' } }, 'Cancel'),
        el('button', { type: 'submit', class: 'btn btn-primary', dataset: { submitProject: '1' } },
          icon(editing ? 'device-floppy' : 'plus', 'me-2'),
          editing ? 'Save changes' : 'Create project',
        ),
      ),
    ),
  );

  const nameInput = root.querySelector('[name="name"]');
  const slugInput = root.querySelector('[name="slug"]');
  if (!editing && nameInput && slugInput) {
    nameInput.addEventListener('input', () => {
      if (slugInput.dataset.touched === '1') return;
      slugInput.value = slugify(nameInput.value);
    });
    slugInput.addEventListener('input', () => { slugInput.dataset.touched = '1'; });
  }

  return root;
}

function field(name, label, value, errors, options = {}) {
  const input = el('input', {
    id: `project-${name}`,
    name,
    type: options.type || 'text',
    class: `form-control${errors?.length ? ' is-invalid' : ''}`,
    value: value ?? '',
    required: options.required,
    min: options.min,
    max: options.max,
    step: options.step,
    pattern: options.pattern,
  });

  return el('div', { class: options.col || 'col-md-6' },
    el('label', { class: 'form-label', for: `project-${name}` }, label),
    input,
    ...(errors || []).map((error) => el('span', { class: 'rmvc-invalid-feedback' }, error)),
  );
}

function selectField(name, label, value, options, config = {}) {
  return el('div', { class: config.col || 'col-md-6' },
    el('label', { class: 'form-label', for: `project-${name}` }, label),
    el('select', { id: `project-${name}`, name, class: 'form-select' },
      ...options.map((option) => el('option', { value: option, selected: option === value }, option[0].toUpperCase() + option.slice(1))),
    ),
  );
}

function dateInputValue(value) {
  if (!value) return '';
  const parsed = value instanceof Date ? value : new Date(value);
  return Number.isNaN(parsed.getTime()) ? '' : parsed.toISOString().slice(0, 10);
}

function slugify(value) {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export default projectFormView;
