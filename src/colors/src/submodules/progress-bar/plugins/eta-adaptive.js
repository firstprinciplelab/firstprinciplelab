
'use strict';

// ETA-Adaptive plugin: tunes rateWindow based on ETA jitter (MAD over recent predictions)
const STATE = Symbol('etaAdaptive');

function ETAAdaptive(opts = {}) {
  const windowMin = (typeof opts.windowMin === 'number') ? opts.windowMin : 10;
  const windowMax = (typeof opts.windowMax === 'number') ? opts.windowMax : 120;
  const history   = (typeof opts.history   === 'number') ? opts.history   : 24;
  const jitterLowMs  = (typeof opts.jitterLowMs  === 'number') ? opts.jitterLowMs  : 500;
  const jitterHighMs = (typeof opts.jitterHighMs === 'number') ? opts.jitterHighMs : 4000;
  const step = (typeof opts.step === 'number') ? opts.step : 5;

  function applyToBar(bar) {
    if (bar === undefined || bar === null) return;
    if (bar[STATE] !== undefined) return;

    bar[STATE] = { preds: [] };

    bar.hooks({
      afterRender() {
        if (!(bar.total > 0)) return;
        const eta = (typeof bar._eta === 'number') ? bar._eta : -1;
        if (!(eta >= 0)) return;

        const pred = Date.now() + eta;
        const st = bar[STATE];
        st.preds.push(pred);
        if (st.preds.length > history) st.preds.shift();

        if (st.preds.length >= (history < 6 ? history : 6)) {
          // mean absolute deviation of predicted finish timestamps
          let mean = 0;
          for (let i = 0; i < st.preds.length; i += 1) mean += st.preds[i];
          mean = mean / st.preds.length;

          let sumAbs = 0;
          for (let i = 0; i < st.preds.length; i += 1) sumAbs += Math.abs(st.preds[i] - mean);
          const mad = sumAbs / st.preds.length;

          if (mad > jitterHighMs && bar.rateWindow < windowMax) {
            bar.rateWindow = Math.min(windowMax, bar.rateWindow + step);
            if (Array.isArray(bar._samples) === true && bar._samples.length > bar.rateWindow) {
              bar._samples = bar._samples.slice(-bar.rateWindow);
            }
          } else if (mad < jitterLowMs && bar.rateWindow > windowMin) {
            bar.rateWindow = Math.max(windowMin, bar.rateWindow - step);
            if (Array.isArray(bar._samples) === true && bar._samples.length > bar.rateWindow) {
              bar._samples = bar._samples.slice(-bar.rateWindow);
            }
          }
        }
      }
    });
  }

  return {
    name: 'eta-adaptive',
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

export default { ETAAdaptive };
