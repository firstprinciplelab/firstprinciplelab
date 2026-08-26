'use strict';

import { el, icon, money, date } from '#rmvc/core/dom.js';

export function projectShowView({ project } = {}) {
  const value = project?.toJSON?.() || project || {};

  return el('section', { dataset: { view: 'rmvc.projects.show', project: value.slug } },
    el('div', { class: 'd-flex flex-wrap align-items-center justify-content-between gap-3 mb-6' },
      el('div', {},
        el('div', { class: 'd-flex align-items-center gap-2 mb-1' },
          el('h4', { class: 'mb-0' }, value.name || 'Project'),
          el('span', { class: `badge bg-label-${value.status === 'active' ? 'success' : 'secondary'}` }, value.status || 'planning'),
        ),
        el('p', { class: 'mb-0 text-body-secondary' }, value.description || 'No description provided.'),
      ),
      el('div', { class: 'd-flex gap-2' },
        el('a', { href: '/rmvc/projects', class: 'btn btn-label-secondary', dataset: { rmvcLink: '1' } }, icon('arrow-left', 'me-2'), 'Projects'),
        el('a', { href: `/rmvc/projects/${encodeURIComponent(value.slug)}/edit`, class: 'btn btn-primary', dataset: { rmvcLink: '1' } }, icon('edit', 'me-2'), 'Edit'),
      ),
    ),

    el('div', { class: 'row g-6' },
      el('div', { class: 'col-xl-8' },
        el('div', { class: 'card' },
          el('div', { class: 'card-header' }, el('h5', { class: 'mb-0' }, 'Project overview')),
          el('div', { class: 'card-body' },
            el('div', { class: 'mb-5' },
              el('div', { class: 'd-flex justify-content-between mb-2' },
                el('span', {}, 'Delivery progress'),
                el('span', { class: 'fw-medium' }, `${value.progress || 0}%`),
              ),
              el('div', { class: 'progress', style: { height: '9px' } },
                el('div', {
                  class: 'progress-bar',
                  style: { width: `${Math.max(0, Math.min(100, Number(value.progress) || 0))}%` },
                  role: 'progressbar',
                  'aria-valuenow': value.progress || 0,
                  'aria-valuemin': '0',
                  'aria-valuemax': '100',
                }),
              ),
            ),
            el('div', { class: 'row g-4' },
              detail('Owner', value.owner || 'Unassigned', 'user'),
              detail('Budget', money(value.budget, value.currency || 'USD'), 'currency-dollar'),
              detail('Due date', date(value.due_at), 'calendar-event'),
              detail('Route key', value.slug || '—', 'route'),
            ),
          ),
        ),
      ),

      el('div', { class: 'col-xl-4' },
        el('div', { class: 'card' },
          el('div', { class: 'card-header' }, el('h5', { class: 'mb-0' }, 'Model state')),
          el('div', { class: 'card-body' },
            el('dl', { class: 'row mb-0' },
              el('dt', { class: 'col-6' }, 'Exists'), el('dd', { class: 'col-6 text-end' }, project?.exists ? 'Yes' : 'No'),
              el('dt', { class: 'col-6' }, 'Dirty'), el('dd', { class: 'col-6 text-end' }, project?.isDirty?.() ? 'Yes' : 'No'),
              el('dt', { class: 'col-6' }, 'Identity'), el('dd', { class: 'col-6 text-end' }, value.id || '—'),
              el('dt', { class: 'col-6' }, 'Updated'), el('dd', { class: 'col-6 text-end' }, date(value.updated_at)),
            ),
          ),
        ),
      ),
    ),
  );
}

function detail(label, value, iconName) {
  return el('div', { class: 'col-md-6' },
    el('div', { class: 'd-flex gap-3' },
      el('span', { class: 'avatar avatar-sm rounded bg-label-primary' }, icon(iconName, 'icon-20px')),
      el('div', {},
        el('small', { class: 'text-body-secondary d-block' }, label),
        el('span', { class: 'fw-medium' }, value),
      ),
    ),
  );
}

export default projectShowView;
