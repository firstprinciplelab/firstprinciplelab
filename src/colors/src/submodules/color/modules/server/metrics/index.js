'use strict';

import os from 'node:os';
import process from 'node:process';

/**
 * Capture a cheap, allocation-bounded server metrics snapshot.
 * Kept as a named export while preserving the historical default object.
 */
export function getMetrics() {
  const memoryUsage = process.memoryUsage();
  const totalMemory = os.totalmem();
  const freeMemory = os.freemem();

  return {
    memory: {
      used: memoryUsage.heapUsed,
      rss: memoryUsage.rss,
      external: memoryUsage.external,
      total: totalMemory,
      free: freeMemory,
    },
    cpu: {
      load: os.loadavg()[0] || 0,
      cores: os.cpus().length,
    },
    uptime: os.uptime(),
    processUptime: process.uptime(),
  };
}

export default Object.freeze({ getMetrics });
