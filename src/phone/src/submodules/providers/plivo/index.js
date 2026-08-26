'use strict';
const createProviderBridge = require('../../../compat/v1/createProviderBridge.cjs');
module.exports = createProviderBridge({ name: 'plivo', modulePath: '../../../providers/plivo/PlivoProvider.mjs', exportName: 'PlivoProvider', required: ['authId', 'authToken', 'fromNumber'] });
