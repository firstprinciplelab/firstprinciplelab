'use strict';
const createProviderBridge = require('../../../compat/v1/createProviderBridge.cjs');
module.exports = createProviderBridge({ name: 'bandwidth', modulePath: '../../../providers/bandwidth/BandwidthProvider.mjs', exportName: 'BandwidthProvider', required: ['apiToken', 'apiSecret', 'userId', 'fromNumber'] });
