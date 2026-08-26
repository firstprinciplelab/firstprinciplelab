'use strict';
export class TcpDrainPlanner { plan(settings={}){return{admission:'stop-new-connections',gracefulTimeoutMs:Math.max(1,Number(settings.drainTimeoutMs)||10000),forceCloseTimeoutMs:Math.max(1,Number(settings.forceCloseTimeoutMs)||2000),steps:['mark-not-ready','stop-admission','wait-for-idle','close-remaining','publish-drain-complete']};} }
export default TcpDrainPlanner;
