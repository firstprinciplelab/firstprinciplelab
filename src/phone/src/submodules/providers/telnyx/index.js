'use strict';
const createProviderBridge = require('../../../compat/v1/createProviderBridge.cjs');
module.exports = createProviderBridge({ name: 'telnyx', modulePath: '../../../providers/telnyx/TelnyxProvider.mjs', exportName: 'TelnyxProvider', required: ['apiKey', 'fromNumber'] });
