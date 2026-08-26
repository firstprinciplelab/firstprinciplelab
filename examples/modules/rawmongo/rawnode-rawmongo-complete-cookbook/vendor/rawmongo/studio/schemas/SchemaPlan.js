'use strict';
import { MigrationPlan } from '../migrations/MigrationPlan.js';
export class SchemaPlan extends MigrationPlan { constructor(options = {}) { super({ kind: 'schema-plan', name: options.name || `schema:${options.collection || 'unknown'}`, ...options }); } }
export default SchemaPlan;
