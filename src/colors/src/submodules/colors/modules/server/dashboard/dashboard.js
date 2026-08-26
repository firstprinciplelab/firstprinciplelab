'use strict';

import { getMetrics } from '../metrics/index.js';
import { memoryProgressBar } from './memoryProgressBar.js';

/**
 * Legacy dashboard adapter with an explicit lifecycle.
 * The historical call remains valid, but the function now returns a controller
 * instead of leaking an unowned interval or process signal handler.
 */
export function displayMetricsDashboard(options = {}) {
  const stream = options.stream || process.stdout;
  const intervalMs = Math.max(100, Number(options.intervalMs ?? 1000));
  const clear = options.clear !== false;
  let timer = null;
  let stopped = false;

  const render = () => {
    if (stopped) return '';
    const metrics = getMetrics();
    const output = [
      '\x1b[36mServer Metrics Dashboard\x1b[0m',
      '\x1b[32mCPU Load:\x1b[0m',
      `    \x1b[33m${metrics.cpu.load.toFixed(2)}\x1b[0m (cores: ${metrics.cpu.cores})`,
      '\x1b[32mMemory Usage:\x1b[0m',
      `    ${memoryProgressBar(metrics.memory.used, metrics.memory.total, options.memoryBar)}`,
      '\x1b[32mUptime:\x1b[0m',
      `    \x1b[34m${Math.floor(metrics.uptime / 60)} minutes\x1b[0m`,
    ].join('\n');

    if (stream?.write) {
      if (clear && stream.isTTY) stream.write('\x1b[2J\x1b[H');
      stream.write(`${output}\n`);
    }
    return output;
  };

  const start = () => {
    if (timer || stopped) return controller;
    render();
    timer = setInterval(render, intervalMs);
    if (options.unref !== false) timer.unref?.();
    return controller;
  };

  const stop = () => {
    stopped = true;
    if (timer) clearInterval(timer);
    timer = null;
    return controller;
  };

  const controller = Object.freeze({
    start,
    stop,
    close: stop,
    dispose: stop,
    render,
    snapshot: () => ({ running: Boolean(timer), stopped, intervalMs }),
  });

  if (options.autoStart !== false) start();
  return controller;
}

export default Object.freeze({ displayMetricsDashboard });
