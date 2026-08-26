'use strict';
const createProviderBridge = require('../../../compat/v1/createProviderBridge.cjs');
module.exports = createProviderBridge({ name: 'infobip', modulePath: '../../../providers/infobip/InfobipProvider.mjs', exportName: 'InfobipProvider', required: ['apiKey', 'baseUrl', 'fromNumber'] });
