'use strict';

import { EventFactory } from './ResultProtocol.mjs';
import { EventBus } from './EventBus.mjs';

export class RunContext {
  constructor(configuration, options = {}) {
    this.config = configuration;
    this.controller = new AbortController();
    this.signal = this.controller.signal;
    this.events = options.events || new EventBus({
      errorPolicy: 'isolate',
      onError: options.onEventError,
    });
    this.eventFactory = new EventFactory({ runId: options.runId, projectId: options.projectId });
    this.startedAt = Date.now();
    this.completedAt = null;
    this.state = 'created';
    this.reason = null;
    this.resources = new Set();
  }

  event(type, payload = {}, context = {}) {
    return this.eventFactory.create(type, payload, { seed: this.config.seed, ...context });
  }

  async emit(type, payload = {}, context = {}) {
    const event = this.event(type, payload, context);
    await this.events.emit(event);
    return event;
  }

  abort(reason = new Error('Run aborted.')) {
    if (this.signal.aborted) return false;
    this.reason = reason;
    this.state = 'aborting';
    this.controller.abort(reason);
    return true;
  }

  track(resource) {
    if (!resource) return () => false;
    this.resources.add(resource);
    return () => this.resources.delete(resource);
  }

  async dispose() {
    if (this.state === 'disposed') return;
    const errors = [];
    for (const resource of Array.from(this.resources).reverse()) {
      try {
        if (typeof resource === 'function') await resource();
        else if (typeof resource.dispose === 'function') await resource.dispose();
        else if (typeof resource.close === 'function') await resource.close();
      } catch (error) { errors.push(error); }
    }
    this.resources.clear();
    this.completedAt = Date.now();
    this.state = 'disposed';
    this.events.close();
    if (errors.length) throw new AggregateError(errors, 'One or more run resources failed to dispose.');
  }
}
