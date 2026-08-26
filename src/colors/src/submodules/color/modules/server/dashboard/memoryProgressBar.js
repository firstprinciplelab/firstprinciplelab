'use strict';

export function memoryProgressBar(used, total, options = {}) {
  const safeTotal = Math.max(1, Number(total) || 1);
  const percentage = Math.max(0, Math.min(100, (Number(used) || 0) / safeTotal * 100));
  const barLength = Math.max(1, Number(options.width ?? 20) | 0);
  const filledLength = Math.round((percentage / 100) * barLength);
  const bar = String(options.complete ?? '█').repeat(filledLength)
    + String(options.incomplete ?? '░').repeat(barLength - filledLength);

  const color = percentage < 50 ? '\x1b[32m' : percentage < 75 ? '\x1b[33m' : '\x1b[31m';
  return `${color}${bar} ${percentage.toFixed(1)}%\x1b[0m`;
}

export default Object.freeze({ memoryProgressBar });
