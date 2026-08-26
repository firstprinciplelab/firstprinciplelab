'use strict';
module.exports = {
  ...require('./ValidationProtocol'),
  ...require('./RemoteValidationController'),
  ...require('./ValidationTransportBridge'),
};
Object.assign(module.exports, require('./installValidatorEnterpriseServices'));
