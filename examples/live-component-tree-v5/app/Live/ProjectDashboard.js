'use strict';

import { LiveComponent, action, prop } from '#live';

export default class ProjectDashboard extends LiveComponent {
  static key = 'project-dashboard';
  static explicitActions = true;
  static actions = {
    renamePanel: action(),
    addMetric: action(),
    removeMetric: action(),
    toggleStats: action(),
  };
  static props = {
    projectId: prop('string').required().maxBytes(128).immutable(),
    title: prop('string').default('RawNode Live v5').maxBytes(256),
    tenantToken: prop('string').default('').sensitive().maxBytes(512),
  };

  async mount(props = {}) {
    await super.mount({
      ...props,
      heading: 'Server-authoritative component tree',
      showStats: true,
      nextMetric: 3,
      metrics: [
        { id: 'requests', label: 'Requests', value: 128_400, unit: '' },
        { id: 'latency', label: 'p95 latency', value: 7.8, unit: 'ms' },
      ],
    });
  }

  renamePanel(heading) {
    this.state.heading = String(heading || '').trim().slice(0, 256) || 'Project metrics';
  }

  addMetric() {
    const sequence = this.state.nextMetric++;
    this.state.metrics.push({
      id: `metric-${sequence}`,
      label: `Metric ${sequence}`,
      value: sequence * 10,
      unit: '',
    });
  }

  removeMetric(metricId) {
    const id = String(metricId || '');
    this.state.metrics = this.state.metrics.filter((metric) => metric.id !== id);
  }

  toggleStats() {
    this.state.showStats = !this.state.showStats;
  }

  async renderInner() {
    const panel = this.state.showStats
      ? await this.child('stats-panel', {
          projectId: this.props.projectId,
          heading: this.state.heading,
          metrics: this.state.metrics,
        }, {
          key: `stats:${this.props.projectId}`,
        })
      : '<p role="status">The nested stats subtree is currently unmounted.</p>';

    const metricButtons = this.state.metrics.map((metric) => `
      <button type="button" rn:click="removeMetric('${escapeJs(metric.id)}')">
        Remove ${escapeHtml(metric.label)}
      </button>
    `).join('');

    return `
      <main class="rn-project-dashboard">
        <header>
          <p>Project ${escapeHtml(this.props.projectId)}</p>
          <h1>${escapeHtml(this.props.title)}</h1>
        </header>
        <div class="rn-actions">
          <button type="button" rn:click="renamePanel('Updated without remounting children')">Update child props</button>
          <button type="button" rn:click="addMetric">Add keyed child</button>
          <button type="button" rn:click="toggleStats">Mount/unmount subtree</button>
          ${metricButtons}
        </div>
        ${panel}
      </main>
    `;
  }
}

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[character]);
}

function escapeJs(value) {
  return String(value ?? '').replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/[\r\n]/g, '');
}
