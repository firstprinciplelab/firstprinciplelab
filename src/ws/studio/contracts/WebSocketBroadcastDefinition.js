'use strict';
import WebSocketEventDefinition from './WebSocketEventDefinition.js';
export class WebSocketBroadcastDefinition extends WebSocketEventDefinition { static kind='broadcast'; static direction='server-to-client'; static acknowledgement=Object.freeze({mode:'none',timeoutMs:5000}); static mutates=false; }
export default WebSocketBroadcastDefinition;
