
'use strict';

// Bytes plugin: configurable IEC/JEDEC/SI humanizers for {bytes} and {throughput}
const STATE = Symbol('bytesPlugin');

function BytesPlugin(opts = {}) {
  const mode = (opts.mode === 'si' || opts.mode === 'jedec' || opts.mode === 'iec') ? opts.mode : 'iec';
  const decimals = (typeof opts.decimals === 'number') ? opts.decimals : 1;

  function human(n) {
    const v0 = (typeof n === 'number') ? n : 0;
    const base = (mode === 'si') ? 1000 : 1024;
    const units = (mode === 'iec')
      ? ['B','KiB','MiB','GiB','TiB','PiB','EiB']
      : (mode === 'jedec')
        ? ['B','KB','MB','GB','TB','PB','EB']
        : ['B','kB','MB','GB','TB','PB','EB'];
    let val = v0;
    let idx = 0;
    while (val >= base && idx < (units.length - 1)) { val = val / base; idx += 1; }
    const d = (val >= 10) ? 0 : decimals;
    return `${val.toFixed(d)} ${units[idx]}`;
  }

  function applyToBar(bar) {
    if (bar === undefined || bar === null) return;
    if (bar[STATE] === true) return;
    bar[STATE] = true;

    if (bar.tokens !== undefined) {
      bar.tokens.bytes = (ctx) => human(ctx.value);
      bar.tokens.throughput = (ctx) => (ctx.elapsedMs > 0 ? human((ctx.value * 1000) / ctx.elapsedMs) + '/s' : '');
      // Optional override for {speed} if user provides ctx.speedBytes
      bar.tokens.speed = (ctx) => (ctx.speedBytes > 0 ? human(ctx.speedBytes) + '/s' : '');
    }
  }

  return {
    name: 'bytes',
    setup(target) {
      // ProgressBar instance?
      if (target !== undefined && target !== null && typeof target.hooks === 'function' && Object.prototype.hasOwnProperty.call(target, 'tokens') === true) {
        applyToBar(target);
        return;
      }
      // MultiBar manager?
      if (target !== undefined && target !== null && typeof target.hooks === 'function' && typeof target.create === 'function') {
        target.hooks({
          onCreateBar(bar) { applyToBar(bar); }
        });
      }
    }
  };
}

export default { BytesPlugin };
