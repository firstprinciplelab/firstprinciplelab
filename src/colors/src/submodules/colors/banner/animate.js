'use strict';

import { banner } from './banner.js';
import { bannerMulti } from './multi.js';
import { oklchHueGradient } from '../oklch/index.js';

function isInteractiveTTY(stream) {
  return Boolean(stream && typeof stream.write === 'function' && stream.isTTY === true && !process.env.CI && !process.env.NO_COLOR);
}

/**
 * Animate a banner and return an explicit controller.
 * Existing fire-and-forget calls still work because autoStart defaults to true.
 */
export function animateBanner(input, opts = {}) {
  const stream = opts.stream || process.stdout;
  const interactive = isInteractiveTTY(stream);
  const fps = Math.max(1, Math.min(120, Number(opts.fps ?? 15)));
  const frameInterval = Math.max(1, Math.round(1000 / fps));
  const duration = Math.max(0, Number(opts.duration ?? 0));
  const frameLimit = Math.max(0, Number(opts.frames ?? 0) | 0);
  const hueStep = Number(opts.hueStep ?? 2);
  const startedAt = Date.now();
  let frame = 0;
  let timer = null;
  let running = false;
  let gradient = opts.gradient || oklchHueGradient(['#ff0000', '#0000ff']);

  const output = () => Array.isArray(input)
    ? bannerMulti(input, { ...opts, gradient, padding: opts.padding ?? 0 })
    : banner(input, { ...opts, gradient, padding: opts.padding ?? 0 });

  const rotate = () => {
    if (!gradient || !Array.isArray(gradient.stops)) return;
    gradient.stops = gradient.stops.map((stop) => ({ ...stop, H: ((Number(stop.H) || 0) + hueStep + 360) % 360 }));
  };

  const shouldStop = () => (frameLimit > 0 && frame >= frameLimit)
    || (duration > 0 && Date.now() - startedAt >= duration);

  const render = () => {
    const value = output();
    if (stream?.write) {
      if (interactive) stream.write('\x1b[2J\x1b[H');
      stream.write(`${value}\n`);
    }
    frame++;
    rotate();
    if (shouldStop()) stop();
    return value;
  };

  const tick = () => {
    if (!running) return;
    render();
    if (!running) return;
    timer = setTimeout(tick, frameInterval);
    if (opts.unref !== false) timer.unref?.();
  };

  const start = () => {
    if (running) return controller;
    running = true;
    if (!interactive) {
      render();
      running = false;
      return controller;
    }
    tick();
    return controller;
  };

  const stop = () => {
    running = false;
    if (timer) clearTimeout(timer);
    timer = null;
    if (interactive && stream?.write) stream.write('\x1b[0m\x1b[?25h');
    return controller;
  };

  const controller = Object.freeze({
    start,
    stop,
    close: stop,
    dispose: stop,
    render,
    snapshot: () => ({ running, frame, fps, duration, frameLimit }),
  });

  if (opts.autoStart !== false) start();
  return controller;
}

export default animateBanner;
