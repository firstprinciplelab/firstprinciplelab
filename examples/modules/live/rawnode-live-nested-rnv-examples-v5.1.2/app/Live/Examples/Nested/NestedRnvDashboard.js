'use strict';

import { LiveComponent, action, prop } from '#live';

export default class NestedRnvDashboard extends LiveComponent {
  static key = 'nested-rnv-dashboard';
  static view = 'live.examples.nested-rnv.dashboard';
  static explicitActions = true;

  static actions = {
    renamePanel: action(),
    increaseScale: action(),
    addMetric: action(),
    removeMetric: action(),
    toggleStats: action(),

    recordDescendantEvent: action().validate(([payload]) => {
      return (
        payload !== null
        && typeof payload === 'object'
        && !Array.isArray(payload)
      );
    }),
  };

  static props = {
    projectId: prop('string')
      .required()
      .maxBytes(128)
      .immutable(),

    title: prop('string')
      .default('Nested RawNode Live Components')
      .maxBytes(256),
  };

  async mount() {
    await super.mount({
      heading: 'Server-authoritative metrics',
      showStats: true,
      scale: 1,
      nextMetric: 3,
      sharedPulse: 0,
      descendantEvents: 0,
      lastDescendantEvent: null,

      metrics: [
        {
          id: 'requests',
          label: 'Requests',
          value: 128_400,
          unit: '',
        },
        {
          id: 'latency',
          label: 'p95 latency',
          value: 7.8,
          unit: 'ms',
        },
      ],
    });
  }

  renamePanel() {
    this.state.heading = (
      this.state.heading === 'Server-authoritative metrics'
        ? 'Props changed without remounting children'
        : 'Server-authoritative metrics'
    );
  }

  increaseScale() {
    this.state.scale = Math.min(
      10,
      normalizeInteger(this.state.scale, 1) + 1,
    );
  }

  addMetric() {
    const sequence = normalizeInteger(this.state.nextMetric, 3);

    this.state.nextMetric = sequence + 1;

    this.state.metrics.push({
      id: `metric-${sequence}`,
      label: `Metric ${sequence}`,
      value: sequence * 10,
      unit: '',
    });
  }

  removeMetric(metricId) {
    const id = String(metricId || '').slice(0, 128);

    this.state.metrics = this.state.metrics
      .filter((metric) => metric.id !== id);
  }

  toggleStats() {
    this.state.showStats = !this.state.showStats;
  }

  recordDescendantEvent(payload = {}) {
    this.state.descendantEvents++;
    this.state.sharedPulse++;
    this.state.lastDescendantEvent = safeChildEvent(payload);
  }
}

function normalizeInteger(value, fallback = 0) {
  const number = Number(value);

  return Number.isSafeInteger(number)
    ? number
    : fallback;
}

function safeChildEvent(payload) {
  return {
    metricId: String(payload.metricId || '').slice(0, 128),
    label: String(payload.label || '').slice(0, 256),
    localClicks: Math.max(
      0,
      normalizeInteger(payload.localClicks, 0),
    ),
    childId: String(payload.childId || '').slice(0, 256),
    parentId: String(payload.parentId || '').slice(0, 256),
    rootId: String(payload.rootId || '').slice(0, 256),
    at: Number.isFinite(Number(payload.at))
      ? Number(payload.at)
      : Date.now(),
  };
}
