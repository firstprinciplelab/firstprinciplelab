'use strict';

import { el, icon } from '#rmvc/core/dom.js';

export function diagnosticsView({ report = {} } = {}) {
  const summary = report.summary || {};

  return el('section', { dataset: { view: 'rmvc.diagnostics' } },
    el('div', { class: 'd-flex flex-wrap align-items-center justify-content-between gap-3 mb-6' },
      el('div', {},
        el('h4', { class: 'mb-1' }, 'RMVC diagnostics'),
        el('p', { class: 'mb-0 text-body-secondary' }, 'Router, Store, Model, view registry, and WebSocket snapshots.'),
      ),
      el('button', { type: 'button', class: 'btn btn-outline-primary', dataset: { refreshDiagnostics: '1' } }, icon('refresh', 'me-2'), 'Refresh'),
    ),

    el('div', { class: 'row g-6 mb-6' },
      metric('Routes', summary.routes ?? 0, 'route'),
      metric('Cached models', summary.identities ?? 0, 'database'),
      metric('Store modules', summary.modules ?? 0, 'box-multiple'),
      metric('Views', summary.views ?? 0, 'template'),
    ),

    el('div', { class: 'card' },
      el('div', { class: 'card-header d-flex justify-content-between align-items-center' },
        el('div', {},
          el('h5', { class: 'mb-1' }, 'Complete snapshot'),
          el('small', { class: 'text-body-secondary' }, 'Safe operational metadata only; do not expose secrets in production diagnostics.'),
        ),
        el('span', {
          class: 'badge bg-label-secondary rmvc-network-badge',
          dataset: { state: report.realtime?.state || 'closed', networkState: '1' },
        }, report.realtime?.state || 'disabled'),
      ),
      el('div', { class: 'card-body' },
        el('pre', { class: 'rmvc-code mb-0', dataset: { diagnosticsJson: '1' } }, JSON.stringify(report, null, 2)),
      ),
    ),
  );
}

function metric(label, value, iconName) {
  return el('div', { class: 'col-sm-6 col-xl-3' },
    el('div', { class: 'card h-100' },
      el('div', { class: 'card-body d-flex align-items-center gap-3' },
        el('span', { class: 'avatar avatar-md rounded bg-label-primary' }, icon(iconName, 'icon-24px')),
        el('div', {},
          el('h4', { class: 'mb-0' }, String(value)),
          el('small', { class: 'text-body-secondary' }, label),
        ),
      ),
    ),
  );
}

export default diagnosticsView;
