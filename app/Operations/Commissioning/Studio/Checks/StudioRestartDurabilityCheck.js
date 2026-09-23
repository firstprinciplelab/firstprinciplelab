'use strict';

import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import CommissioningCheck, { CHECK_STATUS } from '../../Contracts/CommissioningCheck.js';
import { sha256, canonicalJson } from '../../../../Studio/Support/canonical.js';

async function snapshot(context) {
  const engagements = [];
  for (const client of [context.config.clientA, context.config.clientB]) {
    if (!client.engagementId) continue;
    const engagement = await context.studio.studioRepository.getEngagement(client.engagementId);
    if (!engagement) continue;
    const projection = await context.studio.studioRepository.getClientProjection(engagement.id);
    const records = await context.studio.studioRepository.listRecords(engagement.id);
    engagements.push({
      id: engagement.id,
      state: engagement.state,
      version: engagement.version,
      updatedAt: engagement.updatedAt,
      records: records.length,
      projectionFingerprint: projection?.fingerprint || null,
    });
  }
  const body = {
    schema: 'fpl.studio-restart-probe.v1',
    driver: context.studio.config.driver,
    diagnostics: await context.studio.studioRepository.diagnostics(),
    engagements,
  };
  return Object.freeze({ ...body, fingerprint: sha256(canonicalJson(body)) });
}

async function atomicWrite(file, value) {
  await mkdir(path.dirname(file), { recursive: true });
  const temp = `${file}.tmp-${process.pid}`;
  await writeFile(temp, JSON.stringify(value, null, 2));
  await rename(temp, file);
}

export default class StudioRestartDurabilityCheck extends CommissioningCheck {
  constructor() {
    super({
      id: 'studio.restart-durability',
      title: 'Studio restart durability',
      description: 'Compares engagement and projection authority across a complete process restart.',
      modes: ['restart'],
    });
  }

  async run(context) {
    const phase = context.config.restart.phase;
    const file = context.config.restart.snapshotFile;
    const current = await snapshot(context);
    if (phase === 'prepare') {
      await atomicWrite(file, current);
      return {
        status: CHECK_STATUS.PASS,
        summary: 'Restart snapshot prepared. Restart the application and rerun with verify phase.',
        evidence: { file, fingerprint: current.fingerprint, engagements: current.engagements.length },
      };
    }
    if (phase !== 'verify') {
      return { status: CHECK_STATUS.FAIL, summary: `Unknown restart phase [${phase}].` };
    }
    const before = JSON.parse(await readFile(file, 'utf8'));
    const matches = before.fingerprint === current.fingerprint;
    return {
      status: matches ? CHECK_STATUS.PASS : CHECK_STATUS.FAIL,
      summary: matches
        ? 'Studio engagement and projection authority survived the process restart.'
        : 'Studio authority changed across the restart boundary.',
      evidence: {
        file,
        beforeFingerprint: before.fingerprint,
        afterFingerprint: current.fingerprint,
        beforeEngagements: before.engagements?.length || 0,
        afterEngagements: current.engagements.length,
      },
    };
  }
}
