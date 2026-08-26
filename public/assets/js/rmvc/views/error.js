'use strict';

import { el, icon } from '#rmvc/core/dom.js';

export function errorView({ error, retry } = {}) {
  return el('section', { class: 'card rmvc-empty border-danger' },
    el('div', { class: 'card-body' },
      icon('alert-triangle', 'icon-64px text-danger mb-4'),
      el('h3', {}, 'The page could not be loaded'),
      el('p', { class: 'text-body-secondary' }, error?.message || 'An unexpected browser MVC error occurred.'),
      el('div', { class: 'd-flex justify-content-center gap-2' },
        el('button', { type: 'button', class: 'btn btn-danger', onClick: () => void retry?.() }, icon('refresh', 'me-2'), 'Try again'),
        el('a', { href: '/rmvc', class: 'btn btn-label-secondary', dataset: { rmvcLink: '1' } }, 'Dashboard'),
      ),
    ),
  );
}

export default errorView;
