'use strict';
import { DataLintReport } from './DataLintReport.js';
import { ModelValidator } from './ModelValidator.js';
import { RelationValidator } from './RelationValidator.js';
import { SeedValidator } from './SeedValidator.js';
export class DataDefinitionValidator {
  constructor(options = {}) { this.model = options.model || new ModelValidator(); this.relation = options.relation || new RelationValidator(); this.seed = options.seed || new SeedValidator(); }
  validate(input, options = {}) { const definition = input?.definition || input; const report = new DataLintReport(`${definition?.kind || 'definition'}:${definition?.id || 'unknown'}`); if (!definition?.kind || !definition?.id) report.add('error','DATA_DEFINITION_IDENTITY_MISSING','Definition kind and id are required.'); if (definition?.kind === 'model') report.merge(this.model.validate(definition)); if (definition?.kind === 'relation') report.merge(this.relation.validate(definition)); if (definition?.kind === 'seed') report.merge(this.seed.validate(definition, options)); return report.toJSON(); }
}
export default DataDefinitionValidator;
