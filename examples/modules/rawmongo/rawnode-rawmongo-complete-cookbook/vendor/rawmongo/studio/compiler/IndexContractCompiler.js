'use strict';
export class IndexContractCompiler {
  compile(modelInput) { const model = modelInput?.definition || modelInput; return Object.freeze((model.indexes || []).map((input, index) => { const key = input.key || input.fields || input; const options = input.options || {}; return Object.freeze({ key: Object.freeze({ ...key }), options: Object.freeze({ name: options.name || `${model.collection}_${Object.keys(key).join('_')}_${index + 1}`, ...options }) }); })); }
}
export default IndexContractCompiler;
