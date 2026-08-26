'use strict';

import { setTimeout as sleep } from 'node:timers/promises';
import { Command } from '../Command.js';

export class ScheduleWorkCommand extends Command {
  constructor(app) {
    super(app);
    this.signature = 'schedule:work {--tick=1000}';
    this.description = 'Run the RawNode scheduler loop until cooperatively stopped.';
  }

  async handle() {
    const runtime = this.app.resolve('console.scheduler');
    const tickMs = Math.max(250, Number(this.option('tick', 1000)) || 1000);
    let ticks = 0; let runs = 0; let failures = 0; let lastMinute = null;
    this.info(`Scheduler worker started with ${tickMs}ms tick.`);
    while (!this.signal()?.aborted) {
      const now = new Date();
      // Run at most once per wall-clock minute, including sub-second ticks.
      const minuteKey = `${now.getFullYear()}-${now.getMonth()}-${now.getDate()}-${now.getHours()}-${now.getMinutes()}`;
      if (minuteKey !== lastMinute && (now.getSeconds() === 0 || ticks === 0)) {
        lastMinute = minuteKey;
        try {
          const result = await runtime.runDue({ date: now, environment: this.context()?.environment, signal: this.signal() });
          runs += result.ran;
          if (!result.ok) failures++;
          this.context()?.progress?.('scheduler.tick', { at: now.toISOString(), ...result });
        } catch (error) {
          if (this.signal()?.aborted) break;
          failures++;
          this.warning(error?.message || String(error));
        }
      }
      ticks++;
      await sleep(tickMs, undefined, { signal: this.signal(), ref: true }).catch((error) => {
        if (!this.signal()?.aborted) throw error;
      });
    }
    return { ok: failures === 0, ticks, runs, failures, stopped: true };
  }
}
export default ScheduleWorkCommand;
