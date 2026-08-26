'use strict';
module.exports = {
  ...require('../enterprise/compatibility/PublicApiManifest'),
  ...require('../enterprise/compatibility/CompatibilityProbe'),
  ...require('./BehavioralContractManifest'),
  ...require('./DifferentialValidationRunner'),
  ...require('./ValidatorCompatibilityLab'),
  defaultCorpus: require('./default-corpus'),
};
