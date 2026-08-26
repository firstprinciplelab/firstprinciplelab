'use strict';
export class UdpAmplificationSimulator { run(options={}){const requestBytes=Math.max(1,Number(options.requestBytes)||64);const responseBytes=Math.max(0,Number(options.responseBytes)||1024);const maximumFactor=Math.max(1,Number(options.maximumFactor)||3);const maximumBytes=Math.max(1,Number(options.maximumBytes)||64*1024);const factor=responseBytes/requestBytes;const allowed=responseBytes<=maximumBytes&&factor<=maximumFactor;return{ok:!allowed,allowed,rejected:!allowed,requestBytes,responseBytes,factor,maximumFactor,maximumBytes};} }
export default UdpAmplificationSimulator;
