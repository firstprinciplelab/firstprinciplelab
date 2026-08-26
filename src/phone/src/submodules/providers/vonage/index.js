'use strict';
const createProviderBridge = require('../../../compat/v1/createProviderBridge.cjs');
module.exports = createProviderBridge({ name: 'vonage', modulePath: '../../../providers/vonage/VonageProvider.mjs', exportName: 'VonageProvider', required: ['apiKey', 'apiSecret', 'fromNumber'] });
