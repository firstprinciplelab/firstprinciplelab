'use strict';
export class FactoryContractCompiler { compile(modelInput) { const model = modelInput?.definition || modelInput; const factory = model.factory; return Object.freeze({ model: model.id, available: Boolean(factory), className: factory?.name || null, states: Object.freeze([...(factory?.states || [])]), synthetic: factory?.synthetic !== false }); } }
export default FactoryContractCompiler;
