'use strict';

export class UdpLossSimulator {
  run(options = {}) {
    const packets = Math.max(1, Number(options.packets) || 1_000);
    const configured = Number(options.lossRate);
    const lossRate = Math.max(
      0,
      Math.min(
        1,
        Number.isFinite(configured) ? configured : 0.1,
      ),
    );
    const lost = Math.round(packets * lossRate);
    return {
      ok: true,
      packets,
      lost,
      dropped: lost,
      delivered: packets - lost,
      lossRate,
    };
  }
}

export default UdpLossSimulator;
