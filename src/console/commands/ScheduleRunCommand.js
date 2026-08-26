'use strict';

import { Command } from '../Command.js';

export class ScheduleRunCommand extends Command {
  constructor(app) {
    super(app);
    this.signature = 'schedule:run {entry?} {--all} {--at=}';
    this.description = 'Run due scheduled commands once, or force one/all schedule entries.';
  }

  async handle() {
    const schedule = this.app.resolve('console.schedule');
    const runtime = this.app.resolve('console.scheduler');
    const at = this.option('at') ? new Date(this.option('at')) : new Date();
    if (Number.isNaN(at.getTime())) throw new TypeError(`Invalid schedule date [${this.option('at')}].`);
    const entry = this.argument('entry');
    let events;
    if (entry) events = schedule.all().filter((event) => event.id === entry || event.command === entry);
    else if (this.option('all', false)) events = schedule.all();
    else events = await schedule.due(at, { application: this.app, environment: this.context()?.environment, signal: this.signal() });
    if (entry && !events.length) throw new Error(`Scheduled entry [${entry}] was not found.`);
    return await runtime.runEvents(events, { date: at, environment: this.context()?.environment, tenant: this.context()?.tenant, signal: this.signal() });
  }
}
export default ScheduleRunCommand;
