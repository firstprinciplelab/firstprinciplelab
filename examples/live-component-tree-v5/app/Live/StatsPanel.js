'use strict';

import { LiveComponent, prop } from '#live';

export default class StatsPanel extends LiveComponent {
  static key = 'stats-panel';
  static props = {
    projectId: prop('string').required().maxBytes(128).immutable(),
    heading: prop('string').default('Project metrics').maxBytes(256),
    metrics: prop('array').required().maxDepth(8).maxBytes(64 * 1024),
  };

  async renderInner() {
    const cards = [];
    for (const metric of this.props.metrics) {
      cards.push(await this.child('metric-card', {
        metricId: String(metric.id),
        label: String(metric.label),
        value: Number(metric.value),
        unit: String(metric.unit || ''),
      }, {
        key: `metric:${metric.id}`,
      }));
    }

    return `
      <section class="rn-stats-panel" aria-labelledby="stats-${escapeAttr(this.props.projectId)}">
        <h2 id="stats-${escapeAttr(this.props.projectId)}">${escapeHtml(this.props.heading)}</h2>
        <div class="rn-metric-grid">${cards.join('')}</div>
      </section>
    `;
  }
}

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[character]);
}

function escapeAttr(value) { return escapeHtml(value).replace(/`/g, '&#96;'); }
