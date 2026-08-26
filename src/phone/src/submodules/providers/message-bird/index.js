'use strict';
const createProviderBridge = require('../../../compat/v1/createProviderBridge.cjs');
module.exports = createProviderBridge({ name: 'message-bird', modulePath: '../../../providers/message-bird/MessageBirdProvider.mjs', exportName: 'MessageBirdProvider', required: ['accessKey', 'fromNumber'] });
