'use strict';
module.exports = {
  ...require('./ValidationDependencyAnalyzer'),
  ...require('./ValidationCapabilityAnalyzer'),
  ...require('./ValidationSecurityAnalyzer'),
  ...require('./ValidationPerformanceAnalyzer'),
};
