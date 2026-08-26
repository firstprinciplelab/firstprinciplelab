'use strict';

import { createHash } from 'node:crypto';
import { stableStringify } from '../safe.js';
import { createPipelineContext } from './PipelineContext.js';
import { PipelineContractError } from '../errors/SupportError.js';

export class PipelinePlan {
  constructor(options = {}) {
    this.name = String(options.name || 'anonymous');
    this.descriptors = Object.freeze([...(options.descriptors || [])]);
    if (typeof options.destination !== 'function') {
      throw new PipelineContractError(`Pipeline plan '${this.name}' requires a destination function.`, {
        code: 'SUPPORT_PIPELINE_DESTINATION_REQUIRED',
        details: { pipeline: this.name },
      });
    }
    if (!options.executor || typeof options.executor.execute !== 'function' || typeof options.executor.compile !== 'function') {
      throw new PipelineContractError(`Pipeline plan '${this.name}' requires a compatible executor.`, {
        code: 'SUPPORT_PIPELINE_EXECUTOR_REQUIRED',
        details: { pipeline: this.name },
      });
    }
    this.destination = options.destination;
    this.executor = options.executor;
    this.options = Object.freeze({ ...(options.options || {}), name: this.name });
    this.id = options.id || createHash('sha256').update(stableStringify({ name: this.name, descriptors: this.descriptors.map((entry) => entry.toJSON?.() || entry) })).digest('hex').slice(0, 24);
    this.createdAt = Date.now();
    Object.freeze(this);
  }

  run(input) { return this.executor.execute(this.descriptors, this.destination, createPipelineContext(input, this.options), this.options); }
  compile() { return this.executor.compile(this.descriptors, this.destination, this.options); }
  explain() {
    return Object.freeze({
      id: this.id,
      name: this.name,
      createdAt: this.createdAt,
      options: this.options,
      middleware: Object.freeze(this.descriptors.map((entry, index) => ({ index, ...(entry.toJSON?.() || entry) }))),
      destination: this.destination?.name || 'anonymous',
    });
  }
}

export default PipelinePlan;
