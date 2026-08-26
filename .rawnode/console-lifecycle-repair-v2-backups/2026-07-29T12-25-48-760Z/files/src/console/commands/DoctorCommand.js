'use strict';

// src/console/commands/DoctorCommand.js

import { Command } from '../Command.js';
import { parseFlags, flagOn, safeResolve, ensureBooted } from './LiveCommandSupport.js';

function check(name, ok, detail = '', severity = ok ? 'ok' : 'error') {
  return { name, ok: !!ok, severity: ok ? 'ok' : severity, detail: detail || '' };
}

async function runModuleDoctor(app, binding) {
  const doctor = safeResolve(app, binding);
  if (!doctor || typeof doctor.handle !== 'function') return null;
  try {
    const result = await doctor.handle();
    return { binding, ok: result?.ok !== false, result };
  } catch (error) {
    return { binding, ok: false, error: error?.message || String(error) };
  }
}

export class DoctorCommand extends Command {
  signature = 'doctor {module}';
  description = 'Run framework-wide production readiness diagnostics.';

  async handle() {
    const flags = parseFlags();
    const moduleName = String(this.argument('module') || '').trim().toLowerCase();
    await ensureBooted(this.app);

    const checks = [];
    const modules = [];

    checks.push(check('app.container', !!this.app, 'Application/container instance is available.'));
    checks.push(check('config', !!safeResolve(this.app, 'config'), 'Config service is resolvable.', 'warning'));
    checks.push(check('logger', !!safeResolve(this.app, 'logger'), 'Logger service is resolvable.', 'warning'));
    checks.push(check('http', !!safeResolve(this.app, 'http') || !!safeResolve(this.app, 'router'), 'HTTP/router service is resolvable.', 'warning'));
    checks.push(check('events', !!safeResolve(this.app, 'events'), 'Event bus is resolvable.', 'warning'));
    checks.push(check('view', !!safeResolve(this.app, 'view'), 'View engine is resolvable.', 'warning'));
    checks.push(check('cache', !!safeResolve(this.app, 'cache'), 'Cache service is resolvable.', 'warning'));
    checks.push(check('redis', !!safeResolve(this.app, 'redis'), 'Redis service is resolvable if configured.', 'info'));
    checks.push(check('mongo', !!safeResolve(this.app, 'mongo') || !!safeResolve(this.app, 'db'), 'Mongo/rawmongo service is resolvable if configured.', 'info'));

    const requested = moduleName ? [`command.${moduleName}.doctor`] : [
      'command.live.doctor',
      'command.http.doctor',
      'command.ws.doctor',
      'command.tcp.doctor',
      'command.mongo.doctor',
      'command.cache.doctor',
      'command.view.doctor',
      'command.session.doctor',
      'command.auth.doctor',
      'command.mail.doctor',
      'command.events.doctor',
    ];

    for (const binding of requested) {
      const result = await runModuleDoctor(this.app, binding);
      if (result) modules.push(result);
    }

    const ok = checks.every((entry) => entry.ok || ['warning', 'info'].includes(entry.severity)) && modules.every((entry) => entry.ok);
    const report = { ok, checks, modules };

    if (flagOn(flags, 'json')) return report;

    this.section('RawNode Doctor');
    for (const entry of checks) {
      const mark = entry.ok ? this.green('OK') : entry.severity === 'warning' ? this.yellow('WARN') : this.red('FAIL');
      this.line(`${mark.padEnd(14)} ${entry.name.padEnd(20)} ${entry.detail}`);
    }

    if (modules.length) {
      this.section('Module Doctors');
      for (const mod of modules) {
        const mark = mod.ok ? this.green('OK') : this.red('FAIL');
        this.line(`${mark.padEnd(14)} ${mod.binding.padEnd(24)} ${mod.error || ''}`);
      }
    }

    if (!ok) process.exitCode = 1;
    return report;
  }
}

export default DoctorCommand;
