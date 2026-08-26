'use strict';

import { FileDiscovery } from '../../discovery/FileDiscovery.mjs';
import { WorkerSupervisor } from '../../workers/WorkerSupervisor.mjs';
import { SnapshotManager } from '../../snapshots/SnapshotManager.mjs';
import { mapLimit } from '../../internal/async.mjs';

export async function listTests(config) {
  const files = (await new FileDiscovery(config).discover()).files;
  const supervisor = new WorkerSupervisor(config);
  const snapshots = new SnapshotManager(config);
  try {
    const results = await mapLimit(files, config.concurrency === 'auto' ? config.runtime.cpuCount : config.concurrency, async (file) => {
      const result = await supervisor.runFile(file, await snapshots.prepare(file), { mode: 'collect' });
      return { file, manifest: result.manifest || [], error: result.infrastructureError || null };
    });
    return { files: results, tests: results.flatMap((entry) => entry.manifest.map((test) => ({ file: entry.file, ...test }))), errors: results.filter((entry) => entry.error) };
  } finally { await supervisor.terminateAll(); }
}
