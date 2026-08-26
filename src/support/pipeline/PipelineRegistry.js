'use strict';

import { PipelineContractError } from '../errors/SupportError.js';
import { PipelinePlan } from './PipelinePlan.js';
import { PipelineResolver } from './PipelineResolver.js';
import { PipelineExecutor } from './PipelineExecutor.js';

export class PipelineRegistry {
  constructor(options = {}) {
    this.resolver = options.resolver || new PipelineResolver(options);
    this.executor = options.executor || new PipelineExecutor({ ...options, resolver: this.resolver });
    this.maxPipelines = Math.max(1, Number(options.maxPipelines) || 2_048);
    this.values = new Map();
    this.frozen = false;
  }

  register(name, pipes, destination, options = {}) {
    if (this.frozen) throw new PipelineContractError('Pipeline registry is frozen.', { code: 'SUPPORT_PIPELINE_REGISTRY_FROZEN' });
    const key = String(name || '').trim();
    if (!key) throw new PipelineContractError('Named pipelines require a stable name.');
    if (this.values.has(key) && options.replace !== true) throw new PipelineContractError(`Pipeline '${key}' is already registered.`, { code: 'SUPPORT_PIPELINE_DUPLICATE' });
    if (!this.values.has(key) && this.values.size >= this.maxPipelines) throw new PipelineContractError(`Pipeline registry exceeds ${this.maxPipelines} plans.`, { code: 'SUPPORT_PIPELINE_REGISTRY_LIMIT' });
    const descriptors = this.resolver.prepare(pipes, options);
    const plan = new PipelinePlan({ name: key, descriptors, destination, executor: this.executor, options });
    this.values.set(key, plan);
    return plan;
  }
  get(name) { return this.values.get(String(name)) || null; }
  has(name) { return this.values.has(String(name)); }
  remove(name) { if (this.frozen) return false; return this.values.delete(String(name)); }
  all() { return Array.from(this.values.values()).sort((a, b) => a.name.localeCompare(b.name)); }
  explain(name) { return this.get(name)?.explain() || null; }
  freeze() { this.frozen = true; return this; }
  snapshot() { return Object.freeze({ frozen: this.frozen, count: this.values.size, pipelines: Object.freeze(this.all().map((plan) => plan.explain())) }); }
}

export default PipelineRegistry;
