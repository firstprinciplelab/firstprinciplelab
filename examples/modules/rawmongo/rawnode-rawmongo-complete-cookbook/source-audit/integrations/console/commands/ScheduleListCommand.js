'use strict';

import { Command } from '../Command.js';

export class ScheduleListCommand extends Command {
  constructor(app) {
    super(app);
    this.signature = 'schedule:list {--due} {--at=}';
    this.description = 'List scheduled RawNode commands, expressions, locks, and run eligibility.';
  }

  async handle() {
    const schedule = this.app.resolve('console.schedule');
    const at = this.option('at') ? new Date(this.option('at')) : new Date();
    if (Number.isNaN(at.getTime())) throw new TypeError(`Invalid schedule date [${this.option('at')}].`);
    const environment = this.context()?.environment || process.env.APP_ENV || process.env.NODE_ENV || 'development';
    const all = schedule.all();
    const due = this.hasOption('due') ? await schedule.due(at, { application: this.app, environment, signal: this.signal() }) : null;
    const selected = due || all;
    const data = [];
    for (const event of selected) {
      data.push({
        ...event.toJSON(),
        due: due ? true : await event.isDue(at, { application: this.app, environment, signal: this.signal() }),
      });
    }
    if (!this.io()?.machine) this.table([
      ['ID', 'Command', 'Expression', 'Due', 'Overlap', 'One server'],
      ...data.map((event) => [event.id, event.command, event.expression, event.due ? 'yes' : 'no', event.overlap ? 'allowed' : 'locked', event.oneServer ? 'yes' : 'no']),
    ]);
    return { ok: true, at: at.toISOString(), count: data.length, schedule: data };
  }
}
export default ScheduleListCommand;
