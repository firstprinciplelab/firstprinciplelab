'use strict';

import { inspectBinding } from '../support/index.js';

const INTEGRATIONS = Object.freeze([
  'events',
  'redis',
  'cache',
  'security',
  'unified',
  'routes',
  'microservice',
  'mongo',
  'validator',
  'ws',
  'websocket',
  'live',
  'sdspa',
  'reactive',
  'editor',
  'view',
]);

export class UdpIntegrationAnalyzer {
  constructor(app = null) {
    this.app = app?.app || app || null;
  }

  all() {
    return Object.fromEntries(
      INTEGRATIONS.map((name) => [
        name,
        inspectBinding(this.app, name),
      ]),
    );
  }

  probe(name) {
    const key = String(name || '').trim().toLowerCase();
    const aliases = {
      websocket: 'ws',
      routes: 'routes',
      mongo: 'mongo',
      microservice: 'microservice',
    };
    const binding = aliases[key] || key;
    const value = inspectBinding(this.app, binding);
    return {
      ok: true,
      integration: key,
      binding,
      ...value,
      transportCreated: false,
      listenerOwned: false,
    };
  }

  analyze() {
    return {
      ok: true,
      issues: [],
      integrations: this.all(),
    };
  }

  probe(name) {
    const normalized = String(name || '').trim();
    const binding = inspectBinding(this.app, normalized);
    return {
      ok: true,
      integration: normalized,
      ...binding,
      required: false,
      transportOwned: false,
      listenerOwned: false,
      note: binding.bound
        ? `RawNode ${normalized} integration is available.`
        : `RawNode ${normalized} integration is optional and not currently bound.`,
    };
  }
}

export default UdpIntegrationAnalyzer;
