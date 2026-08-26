'use strict';
export class UdpPacketInspector { inspect(packet){const value=packet instanceof Uint8Array?packet:new TextEncoder().encode(String(packet??''));return Object.freeze({bytes:value.byteLength,preview:Array.from(value.slice(0,64)),truncated:value.byteLength>64});} }
export default UdpPacketInspector;
