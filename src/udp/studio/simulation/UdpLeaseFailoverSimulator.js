'use strict';
export class UdpLeaseFailoverSimulator { run(options={}){const ttlMs=Math.max(1000,Number(options.ttlMs)||15000);const renewMs=Math.max(100,Number(options.renewMs)||5000);const reacquireMs=Math.max(100,Number(options.reacquireMs)||2000);return{ok:renewMs<ttlMs,states:['pending','held','lost','standby','held'],ttlMs,renewMs,reacquireMs,maximumGapMs:ttlMs+reacquireMs};} }
export default UdpLeaseFailoverSimulator;
