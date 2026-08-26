'use strict';
export class UdpPresenceInspector { constructor(runtime){this.runtime=runtime;} async snapshot(){const value=await this.runtime.catalog();const definitions=Array.isArray(value)?value:value.definitions||[];return Object.freeze({definitions:definitions.filter((entry)=>entry.kind==='presence')});} }
export default UdpPresenceInspector;
