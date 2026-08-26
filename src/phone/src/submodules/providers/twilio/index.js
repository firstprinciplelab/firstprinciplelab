'use strict';
const createProviderBridge = require('../../../compat/v1/createProviderBridge.cjs');
module.exports = createProviderBridge({ name: 'twilio', modulePath: '../../../providers/twilio/TwilioProvider.mjs', exportName: 'TwilioProvider', required: ['accountSid', 'authToken', 'fromNumber'] });
