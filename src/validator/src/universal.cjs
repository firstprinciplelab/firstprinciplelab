'use strict';
const { UniversalRuntimeLoader } = require('./runtime/node/UniversalRuntimeLoader');
const loader = new UniversalRuntimeLoader();
module.exports = {
  UniversalRuntimeLoader,
  loadUniversalValidator: (options = {}) => options.fresh ? new UniversalRuntimeLoader(options).load() : loader.load(),
  createUniversalValidatorManager: async (options = {}) => await new UniversalRuntimeLoader(options).manager(),
};
