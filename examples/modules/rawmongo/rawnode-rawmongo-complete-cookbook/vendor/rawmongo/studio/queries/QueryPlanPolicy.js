'use strict';
export class QueryPlanPolicy { constructor(input = {}) { this.rejectCollectionScan = input.rejectCollectionScan === true; this.maxExecutionMs = input.maxExecutionMs || 1000; this.maxExaminedRatio = input.maxExaminedRatio || 100; Object.freeze(this); } }
export default QueryPlanPolicy;
