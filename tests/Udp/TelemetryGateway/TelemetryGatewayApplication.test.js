'use strict';
import test from 'node:test';
import assert from 'node:assert/strict';
import TelemetryGatewayApplication from '../../../app/Udp/Applications/TelemetryGatewayApplication.js';
import TelemetryIngestCommand from '../../../app/Udp/Commands/TelemetryIngestCommand.js';
test('Telemetry Gateway exposes stable application and operation contracts',()=>{assert.equal(TelemetryGatewayApplication.describe().id,'telemetry.gateway');const command=TelemetryIngestCommand.describe();assert.equal(command.reliability,'reliable');assert.equal(command.response,'required');assert.equal(command.security.encryption,'required');});
