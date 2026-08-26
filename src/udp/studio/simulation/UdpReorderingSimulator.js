'use strict';
export class UdpReorderingSimulator { run(options={}){const packets=Math.max(2,Number(options.packets)||100);const window=Math.max(1,Number(options.window)||64);const reordered=Math.min(packets-1,Math.max(1,Number(options.reordered)||Math.floor(packets/10)));return{ok:reordered<=window,packets,reordered,reorderWindow:window,rejected:Math.max(0,reordered-window)};} }
export default UdpReorderingSimulator;
