'use strict';

import { LiveComponent, action, prop } from '#live';

export default class MetricCard extends LiveComponent {
  static key = 'metric-card';
  static explicitActions = true;
  static actions = { incrementLocal: action() };
  static props = {
    metricId: prop('string').required().maxBytes(128).immutable(),
    label: prop('string').required().maxBytes(256),
    value: prop('number').required().coerce(),
    unit: prop('string').default('').maxBytes(32),
  };

  async mount(props = {}) {
    await super.mount({ ...props, localClicks: 0 });
  }

  incrementLocal() {
    this.state.localClicks += 1;
  }

  async renderInner() {
    return `
      <article class="rn-metric-card" data-metric-id="${escapeAttr(this.props.metricId)}">
        <header>
          <span>${escapeHtml(this.props.label)}</span>
          <strong>${escapeHtml(this.props.value)}${escapeHtml(this.props.unit)}</strong>
        </header>
        <button type="button" rn:click="incrementLocal">Local clicks: ${this.state.localClicks}</button>
      </article>
    `;
  }
}

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[character]);
}

function escapeAttr(value) { return escapeHtml(value).replace(/`/g, '&#96;'); }
