'use strict';

// src/console/commands/EventsListCommand.js

import { Command } from '../Command.js';
import { parseFlags } from '../utils/GeneratorUtils.js';


function safeArray(v) {
  return Array.isArray(v) ? v : [];
}

function fnLabel(fn) {
  if (!fn) return '(unknown)';
  return fn.name && fn.name.length ? fn.name : '(anonymous)';
}

export class EventsListCommand extends Command {
  signature = 'events:list';
  description = 'List registered event listeners/pattern listeners + history/metrics summary';

  constructor(app) {
    super(app);
  }

  async handle() {
    const flags = parseFlags(process.argv.slice(2));
    const asJson = flags['--json'] === true;
    const details = flags['--details'] === true;

    await this.app.boot();

    const events = this.app.resolve('events');

    const snap = {
      exact: [],
      patterns: [],
      any: [],
      history: [],
      metrics: [],
    };

    // Exact listeners
    const exactNames =
      typeof events.eventNames === 'function'
        ? events.eventNames()
        : (events._listeners ? Array.from(events._listeners.keys()) : []);

    for (const name of exactNames) {
      let count = 0;
      let labels = [];

      if (events._listeners && typeof events._listeners.get === 'function') {
        const bucket = events._listeners.get(name) || [];
        count = bucket.length;
        labels = bucket.map((e) => fnLabel(e.fn || e));
      } else if (typeof events.listeners === 'function') {
        const list = events.listeners(name) || [];
        count = list.length;
        labels = list.map(fnLabel);
      }

      snap.exact.push({
        eventName: name,
        count,
        listeners: details ? labels : undefined,
      });
    }

    // Pattern listeners (v2 bus)
    if (Array.isArray(events._patternListeners)) {
      snap.patterns = events._patternListeners.map((p) => ({
        pattern: p.pattern ?? '(unknown)',
        priority: p.priority ?? 0,
        once: !!p.once,
        listener: details ? fnLabel(p.fn) : undefined,
      }));
    }

    // Any listeners
    if (Array.isArray(events._anyListeners)) {
      snap.any = events._anyListeners.map((a) => ({
        priority: a.priority ?? 0,
        once: !!a.once,
        listener: details ? fnLabel(a.fn) : undefined,
      }));
    }

    // History
    if (events._history && typeof events._history.entries === 'function') {
      for (const [eventName, arr] of events._history.entries()) {
        snap.history.push({ eventName, count: safeArray(arr).length });
      }
    }

    // Metrics
    if (events._metrics && typeof events._metrics.entries === 'function') {
      for (const [eventName, m] of events._metrics.entries()) {
        const count = Number(m.count || 0) || 0;
        const totalMs = Number(m.totalMs || 0) || 0;
        const avgMs = count > 0 ? totalMs / count : 0;
        snap.metrics.push({
          eventName,
          count,
          errorCount: Number(m.errorCount || 0) || 0,
          avgMs,
          minMs: Number(m.minMs || 0) || 0,
          maxMs: Number(m.maxMs || 0) || 0,
        });
      }
    }

    if (asJson) {
      console.log(JSON.stringify(snap, null, 2));
      return;
    }

    // Pretty output
    console.log('Event Bus: listeners\n');

    console.log(`Exact events: ${snap.exact.length}`);
    for (const e of snap.exact.sort((a, b) => a.eventName.localeCompare(b.eventName))) {
      console.log(`  - ${e.eventName} (${e.count})`);
      if (details && Array.isArray(e.listeners)) {
        for (const l of e.listeners) console.log(`      • ${l}`);
      }
    }

    if (snap.patterns.length) {
      console.log(`\nPattern listeners: ${snap.patterns.length}`);
      for (const p of snap.patterns) {
        console.log(`  - ${p.pattern} (priority=${p.priority}, once=${p.once ? 'yes' : 'no'})`);
        if (details && p.listener) console.log(`      • ${p.listener}`);
      }
    }

    if (snap.any.length) {
      console.log(`\nAny ("*") listeners: ${snap.any.length}`);
      for (const a of snap.any) {
        console.log(`  - priority=${a.priority}, once=${a.once ? 'yes' : 'no'}`);
        if (details && a.listener) console.log(`      • ${a.listener}`);
      }
    }

    if (snap.history.length) {
      console.log('\nHistory (counts):');
      for (const h of snap.history.sort((a, b) => b.count - a.count)) {
        console.log(`  - ${h.eventName}: ${h.count}`);
      }
    }

    if (snap.metrics.length) {
      console.log('\nMetrics (avg ms):');
      for (const m of snap.metrics.sort((a, b) => b.avgMs - a.avgMs)) {
        console.log(
          `  - ${m.eventName}: count=${m.count} err=${m.errorCount} avg=${m.avgMs.toFixed(3)} min=${m.minMs.toFixed(3)} max=${m.maxMs.toFixed(3)}`
        );
      }
    }
  }
}
