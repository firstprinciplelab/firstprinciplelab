'use strict';
import { TcpScenarioDefinition } from '#tcp/studio/index.js';
export default class DeviceReconnectScenario extends TcpScenarioDefinition { static id='device.reconnect'; static subject='telemetry.ingest'; static simulation='reconnect'; static steps=Object.freeze([{type:'disconnect'},{type:'reconnect'}]); static expected=Object.freeze({ok:true}); }
