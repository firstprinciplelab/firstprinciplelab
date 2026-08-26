'use strict';
export class ModelCachePolicy { constructor(input = {}) { this.enabled = input.enabled === true; this.ttlSeconds = Math.max(0, Number(input.ttlSeconds || 0)); this.staleSeconds = Math.max(0, Number(input.staleSeconds || 0)); this.negativeTtlSeconds = Math.max(0, Number(input.negativeTtlSeconds || 0)); this.tags = Object.freeze([...(input.tags || [])]); this.invalidateOn = Object.freeze([...(input.invalidateOn || ['created','updated','deleted','restored'])]); Object.freeze(this); } static fromModel(model) { return new this(model?.cache || {}); } }
export default ModelCachePolicy;
