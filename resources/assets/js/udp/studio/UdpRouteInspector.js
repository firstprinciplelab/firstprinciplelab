'use strict';
const KINDS=new Set(['datagram','command','query','event','broadcast']);
export class UdpRouteInspector { constructor(runtime){this.runtime=runtime;} async all(){const value=await this.runtime.catalog();const definitions=Array.isArray(value)?value:value.definitions||[];return definitions.filter((entry)=>KINDS.has(entry.kind));} }
export default UdpRouteInspector;
