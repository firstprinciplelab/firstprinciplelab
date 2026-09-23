'use strict';

import { readFile } from 'node:fs/promises';
import path from 'node:path';
import CommissioningCheck, { CHECK_STATUS } from '../../Contracts/CommissioningCheck.js';
import { runCommand } from '../../Support/process.js';

export default class StudioRouteSecurityCheck extends CommissioningCheck {
  constructor() {
    super({
      id: 'studio.routes-security',
      title: 'Studio and Client Portal route security',
      description: 'Validates authenticated groups, client isolation, CSRF metadata, and route registration.',
      timeoutMs: 120_000,
    });
  }

  async run({ config }) {
    const routePath = path.join(config.root, 'routes', 'studio.js');
    const source = await readFile(routePath, 'utf8');
    const sourceFailures = [];
    for (const pattern of [
      /prefix:\s*['"]\/workspace\/studio['"]/, /prefix:\s*['"]\/portal['"]/,
      /authenticated:\s*true/, /organizationScoped:\s*true/, /clientIsolated:\s*true/,
      /meta\(\{\s*csrf:\s*true\s*\}\)/,
    ]) if (!pattern.test(source)) sourceFailures.push(String(pattern));

    let doctor = { ok: true, code: 0, stdout: '', stderr: '' };
    let listing = { ok: true, code: 0, stdout: source, stderr: '' };
    if (config.runRouteCommands) {
      doctor = await runCommand(config.commands.routeDoctor, {
        cwd: config.root,
        timeoutMs: config.processTimeoutMs,
      });
      listing = await runCommand(config.commands.routeList, {
        cwd: config.root,
        timeoutMs: config.processTimeoutMs,
      });
    }

    const output = `${listing.stdout}\n${listing.stderr}`;
    const missingRoutes = config.expectedRoutes.filter((name) => !output.includes(name));
    const failed = sourceFailures.length || !doctor.ok || !listing.ok || missingRoutes.length;

    return {
      status: failed ? CHECK_STATUS.FAIL : CHECK_STATUS.PASS,
      summary: failed
        ? 'Studio or Client Portal route security failed validation.'
        : 'Studio and Client Portal routes are authenticated, isolated, CSRF-protected, and registered.',
      evidence: {
        routePath,
        sourceFailures,
        routeDoctorExit: doctor.code,
        routeListExit: listing.code,
        missingRoutes,
      },
      recommendations: [
        ...sourceFailures.map((failure) => `Restore required route contract ${failure}.`),
        ...missingRoutes.map((name) => `Register route ${name}.`),
      ],
    };
  }
}
