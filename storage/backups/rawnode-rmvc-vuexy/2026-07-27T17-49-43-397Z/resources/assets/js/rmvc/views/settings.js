'use strict';

import { el, icon } from '#rmvc/core/dom.js';

export function settingsView({ settings = {} } = {}) {
  return el('section', { dataset: { view: 'rmvc.settings' } },
    el('div', { class: 'mb-6' },
      el('h4', { class: 'mb-1' }, 'Application settings'),
      el('p', { class: 'mb-0 text-body-secondary' }, 'These values live in the persistent, cross-tab RawNode Store.'),
    ),

    el('form', { action: '/rmvc/settings', method: 'post', class: 'card' },
      el('div', { class: 'card-header' }, el('h5', { class: 'mb-0' }, 'Interface preferences')),
      el('div', { class: 'card-body' },
        el('div', { class: 'row g-5' },
          el('div', { class: 'col-md-4' },
            el('label', { class: 'form-label', for: 'settings-theme' }, 'Theme'),
            el('select', { id: 'settings-theme', name: 'theme', class: 'form-select' },
              option('dark', 'Dark', settings.theme),
              option('light', 'Light', settings.theme),
              option('system', 'System', settings.theme),
            ),
          ),
          el('div', { class: 'col-md-4' },
            el('label', { class: 'form-label', for: 'settings-density' }, 'Density'),
            el('select', { id: 'settings-density', name: 'density', class: 'form-select' },
              option('compact', 'Compact', settings.density),
              option('comfortable', 'Comfortable', settings.density),
            ),
          ),
          el('div', { class: 'col-md-4' },
            el('label', { class: 'form-label d-block' }, 'Sidebar'),
            el('div', { class: 'form-check form-switch mt-2' },
              el('input', {
                id: 'settings-sidebar',
                name: 'sidebarCollapsed',
                type: 'checkbox',
                class: 'form-check-input',
                value: 'true',
                checked: settings.sidebarCollapsed === true,
              }),
              el('label', { class: 'form-check-label', for: 'settings-sidebar' }, 'Start collapsed'),
            ),
          ),
        ),

        el('hr', { class: 'my-6' }),

        el('div', { class: 'alert alert-primary d-flex align-items-start gap-3 mb-0' },
          icon('database-check', 'icon-24px'),
          el('div', {},
            el('h6', { class: 'alert-heading mb-1' }, 'Transactional update'),
            el('p', { class: 'mb-0' }, 'The controller applies all settings inside one Store transaction. A failure rolls the entire snapshot back.'),
          ),
        ),
      ),
      el('div', { class: 'card-footer text-end' },
        el('button', { type: 'submit', class: 'btn btn-primary' }, icon('device-floppy', 'me-2'), 'Save settings'),
      ),
    ),
  );
}

function option(value, label, selected) {
  return el('option', { value, selected: value === selected }, label);
}

export default settingsView;
