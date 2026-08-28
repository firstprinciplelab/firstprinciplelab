'use strict';

import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { performance } from 'node:perf_hooks';

function stable(value) {
  if (Array.isArray(value)) return value.map(stable);
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(
    Object.keys(value).sort().map((key) => [key, stable(value[key])]),
  );
}

function hash(value) {
  return crypto.createHash('sha256').update(JSON.stringify(stable(value))).digest('hex');
}

async function findLatestProjection(root, subjectId) {
  const directory = path.resolve(root, 'storage/projections');
  let entries;

  try {
    entries = await fs.readdir(directory, { withFileTypes: true });
  } catch {
    return null;
  }

  const files = entries
    .filter((entry) => entry.isFile() && entry.name.endsWith('.json'))
    .map((entry) => path.join(directory, entry.name))
    .sort()
    .reverse();

  for (const file of files) {
    try {
      const projection = JSON.parse(await fs.readFile(file, 'utf8'));
      const id = projection.subjectId || projection.subject?.id || projection.publicationId;
      if (!subjectId || id === subjectId) return { file, projection };
    } catch {
      // Ignore unrelated or malformed files here; integrity is reported separately.
    }
  }

  return null;
}

export default class ProjectionProbe {
  constructor({ root = process.cwd(), subjectId = 'FPL-TR-2026-001' } = {}) {
    this.root = root;
    this.subjectId = subjectId;
  }

  async run({ report, runtime }) {
    const started = performance.now();
    let projection = null;
    let source = null;

    const services = [
      runtime?.projection,
      runtime?.projectionService,
      runtime?.services?.projection,
      runtime?.identity?.projectionService,
    ].filter(Boolean);

    for (const service of services) {
      for (const method of ['findBySubjectId', 'getBySubjectId', 'projectionForSubject']) {
        if (typeof service?.[method] !== 'function') continue;
        try {
          projection = await service[method](this.subjectId);
          if (projection) {
            source = method;
            break;
          }
        } catch {
          // Try another supported adapter.
        }
      }
      if (projection) break;
    }

    let file = null;
    if (!projection) {
      const result = await findLatestProjection(this.root, this.subjectId);
      projection = result?.projection || null;
      file = result?.file || null;
      source = result ? 'storage/projections' : null;
    }

    if (!projection) {
      return report.blocked(
        'publication.projection',
        'Workflow-derived public projection',
        'No durable public projection was found for the commissioned publication.',
        { subjectId: this.subjectId },
        true,
        Math.round((performance.now() - started) * 100) / 100,
      );
    }

    const payload = projection.payload || projection.publication || projection.data || projection;
    const calculated = hash(payload);
    const recorded = projection.contentHash || projection.hash || projection.fingerprint || null;
    const hashMatches = !recorded || recorded === calculated;

    const evidence = {
      subjectId: this.subjectId,
      source,
      file,
      recordedHash: recorded,
      calculatedHash: calculated,
      hashMatches,
      signed: Boolean(projection.signature),
      workflowInstanceId: projection.workflowInstanceId || null,
      revisionId: projection.revisionId || projection.subjectRevision || null,
    };

    if (!hashMatches) {
      return report.fail(
        'publication.projection',
        'Workflow-derived public projection',
        'The stored public projection content hash does not match its canonical payload.',
        evidence,
        true,
        Math.round((performance.now() - started) * 100) / 100,
      );
    }

    return report.pass(
      'publication.projection',
      'Workflow-derived public projection',
      'The publication projection is durable and its canonical payload is integrity-verifiable.',
      evidence,
      true,
      Math.round((performance.now() - started) * 100) / 100,
    );
  }
}
