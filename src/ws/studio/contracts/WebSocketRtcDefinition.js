'use strict';
import WebSocketDefinition from './WebSocketDefinition.js';
import { deepFreeze, uniqueStrings } from '../support/index.js';
export class WebSocketRtcDefinition extends WebSocketDefinition { static kind='rtc'; static topology='mesh'; static maxPeers=64; static signalingNamespace='/rtc'; static stun=Object.freeze([]); static relayFallback=true; static distributedDirectory=false;
static describe(){ return deepFreeze({ ...super.describe(),topology:String(this.topology||'mesh'),maxPeers:Math.max(2,Number(this.maxPeers)||64),signalingNamespace:String(this.signalingNamespace||'/rtc'),stun:uniqueStrings(this.stun),relayFallback:this.relayFallback!==false,distributedDirectory:this.distributedDirectory===true }); }}
export default WebSocketRtcDefinition;
