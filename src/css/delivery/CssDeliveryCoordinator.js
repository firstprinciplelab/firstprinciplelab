'use strict';
import { DifferentialCssPlanner } from './DifferentialCssPlanner.js';
import { CssEarlyHintPlanner } from './CssEarlyHintPlanner.js';
import { CssPrefetchPlanner } from './CssPrefetchPlanner.js';
import { CssDeliveryMetrics } from './CssDeliveryMetrics.js';
import { deepFreeze } from '../intelligence/support.js';
export class CssDeliveryCoordinator { constructor(options = {}) { this.metrics = options.deliveryMetrics || new CssDeliveryMetrics({ metrics: options.metrics }); this.planner = options.planner || new DifferentialCssPlanner({ manager: options.manager, metrics: this.metrics }); this.hints = options.hints || new CssEarlyHintPlanner(); this.prefetch = options.prefetch || new CssPrefetchPlanner(options); this.stream = options.stream || options.manager?.stream || null; }
  plan(context = {}) { const delivery = this.planner.plan(context); const hints = this.hints.plan(delivery.fetch, context.hints); this.metrics.hint(hints.links.length); return deepFreeze({ ...delivery, hints }); }
  async deliver(response, context = {}) { const plan = this.plan(context); if (plan.hints.links.length) { if (typeof response?.writeEarlyHints === 'function') response.writeEarlyHints({ link: plan.hints.links }); else response?.setHeader?.('link', plan.hints.links); } let streamed = null; if (context.streamCritical !== false && this.stream && response?.write) { streamed = await this.stream.flushCritical(response, { roots: context.roots, nonce: context.nonce }); this.metrics.stream(streamed.bytes); } return deepFreeze({ plan, streamed }); }
  observeNavigation(from, to, weight = 1) { return this.prefetch.observe(from, to, weight); }
  snapshot() { return deepFreeze({ metrics: this.metrics.snapshot(), prefetch: this.prefetch.snapshot() }); }
}
export default CssDeliveryCoordinator;
