'use strict';
import test from 'node:test';
import assert from 'node:assert/strict';
import DeviceGatewayApplication from '../../../app/Tcp/Applications/DeviceGatewayApplication.js';
test('DeviceGatewayApplication exposes a stable TCP Studio contract',()=>{const value=DeviceGatewayApplication.describe();assert.equal(value.kind,'application');assert.equal(value.id,'device.gateway');});
