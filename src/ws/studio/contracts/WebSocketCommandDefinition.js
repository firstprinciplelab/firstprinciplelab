'use strict';
import WebSocketEventDefinition from './WebSocketEventDefinition.js';
export class WebSocketCommandDefinition extends WebSocketEventDefinition { static kind='command'; static direction='client-to-server'; static mutates=true; static acknowledgement=Object.freeze({mode:'required',timeoutMs:5000}); }
export default WebSocketCommandDefinition;
