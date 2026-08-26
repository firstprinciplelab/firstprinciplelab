'use strict';
import { QueryPlanAnalyzer } from '../analysis/QueryPlanAnalyzer.js';
import { DataSafetyError } from '../errors/DataStudioError.js';
export class QueryGuard { constructor(options = {}) { this.analyzer = options.analyzer || new QueryPlanAnalyzer(); this.policy = options.policy || {}; } assert(explain) { const result = this.analyzer.analyze(explain, this.policy); if (!result.ok || (this.policy.rejectCollectionScan && result.issues.some((entry) => entry.code === 'DATA_QUERY_COLLECTION_SCAN'))) throw new DataSafetyError('Query plan rejected.', { details: result }); return result; } }
export default QueryGuard;
