'use strict';
const { request } = require('../../api/client');

class Load {
  constructor(cfg){ this.cfg = cfg; }
  async run() {
    const url = process.env.RNT_LOAD_URL || 'http://127.0.0.1:3000/';
    const conns = Number(process.env.RNT_LOAD_CONN || 10);
    const dur = Number(process.env.RNT_LOAD_DUR || 3000);

    const end = Date.now() + dur;
    let ok=0, fail=0;
    await Promise.all(Array.from({length:conns}).map(async ()=>{
      while (Date.now() < end) {
        try { const res = await request('GET', url); if (res.status === 200) { ok+=1; } else { fail+=1; } }
        catch { fail+=1; }
      }
    }));
    console.log(`[rnt] load: ok=${ok} fail=${fail} duration=${dur}ms connections=${conns}`);
  }
}
module.exports = { Load };
