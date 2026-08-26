'use strict';

import { el, icon } from '#rmvc/core/dom.js';

export function notFoundView({ path = location.pathname } = {}) {
  return el('section', { class: 'card rmvc-empty' },
    el('div', { class: 'card-body' },
      icon('map-off', 'icon-64px text-primary mb-4'),
      el('h3', {}, 'Page not found'),
      el('p', { class: 'text-body-secondary' }, `No browser MVC route matches ${path}.`),
      el('a', { href: '/rmvc', class: 'btn btn-primary', dataset: { rmvcLink: '1' } }, icon('home', 'me-2'), 'Dashboard'),
    ),
  );
}

export default notFoundView;
