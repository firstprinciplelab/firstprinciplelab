'use strict';

import os from 'node:os';
import { performance } from 'node:perf_hooks';
import { WorkerSupervisor } from '../workers/WorkerSupervisor.mjs';
import { SnapshotManager } from '../snapshots/SnapshotManager.mjs';
import { CoverageMerger, formatCoverageText } from '../coverage/CoverageMerger.mjs';
import { createSummary, mergeFileResult, finalizeSummary } from '../runtime/summary.mjs';
import { delay } from '../internal/async.mjs';
import { serializeError } from '../runtime/errors.mjs';

export class Scheduler {
  constructor(runContext, options = {}) {
    this.context = runContext;
    this.config = runContext.config;
    this.caches = options.caches;
    this.snapshots = options.snapshots || new SnapshotManager(this.config);
    this.coverage = options.coverage || new CoverageMerger(this.config);
    this.summary = createSummary();
    this.summary.seed = this.config.seed;
    this.summary.shard = this.config.shard;
    this.queue = [];
    this.cursor = 0;
    this.bailed = false;
    this.failedFiles = new Set();
    this.supervisor = new WorkerSupervisor(this.config, {
      signal: this.context.signal,
      onEvent: (event) => this._forwardWorkerEvent(event),
    });
  }

  concurrency(taskCount) {
    if (!taskCount) return 0;
    if (this.config.concurrency !== 'auto') return Math.min(this.config.concurrency, taskCount);
    const available = os.availableParallelism?.() || os.cpus().length || 1;
    return Math.max(1, Math.min(available, taskCount));
  }

  async run(plan, { beforeComplete = null } = {}) {
    const startedAt = performance.now();
    this.queue = Array.from(plan.tasks);
    const slots = this.concurrency(this.queue.length);
    await this.context.emit('run:start', { totalFiles: this.queue.length, concurrency: slots, seed: plan.seed, shard: plan.shard });
    for (const task of this.queue) await this.context.emit('file:queued', { file: task.file, index: task.index }, { fileId: task.file });

    await Promise.all(Array.from({ length: slots }, (_value, slot) => this._workerLoop(slot + 1)));
    await this.supervisor.terminateAll();

    if (this.config.coverage.enabled) {
      const report = await this.coverage.report();
      const thresholds = this.coverage.checkThresholds(report);
      this.summary.coverage = { ...report.summary, thresholds };
      await this.coverage.write(report);
      if (this.config.coverage.reporters.includes('text')) process.stdout.write(`${formatCoverageText(report)}\n`);
      if (!thresholds.ok) {
        this.summary.failures.push({
          name: 'CoverageThresholdError',
          message: 'Coverage thresholds were not met.',
          code: 'RNT_COVERAGE_THRESHOLD',
          details: thresholds.failures,
        });
      }
      await this.context.emit('coverage:complete', { summary: report.summary, thresholds });
    }

    Object.assign(this.summary.snapshots, this.snapshots.stats);
    if (typeof beforeComplete === 'function') {
      try {
        await beforeComplete(this.summary);
      } catch (error) {
        this.summary.failures.push({
          ...serializeError(error),
          code: error?.code || 'RNT_GLOBAL_TEARDOWN',
          phase: 'globalTeardown',
        });
      }
    }
    this.summary.durationMs = performance.now() - startedAt;
    this.summary.interrupted = this.context.signal.aborted && this.context.signal.reason?.code !== 'RNT_BAIL';
    finalizeSummary(this.summary, { failOnFlaky: this.config.failOnFlaky });
    await this.context.emit(this.summary.interrupted ? 'run:interrupted' : 'run:complete', this.summary);
    await this.caches?.recordFailures(Array.from(this.failedFiles));
    await this.caches?.save();
    return this.summary;
  }

  async _workerLoop(slot) {
    while (!this.context.signal.aborted && !this.bailed) {
      const index = this.cursor++;
      if (index >= this.queue.length) return;
      const task = this.queue[index];
      await this._runTask(task, slot);
    }
  }

  async _runTask(task, slot) {
    const file = task.file;
    await this.context.emit('file:start', { file, slot }, { fileId: file, workerId: slot });
    const snapshotInput = await this.snapshots.prepare(file);
    let result;
    let attempt = 0;
    let infrastructureRetries = Math.max(0, Number(this.config.worker.infrastructureRetries) || 0);
    let fileRetries = Math.max(0, Number(this.config.retries.files) || 0);

    while (!this.context.signal.aborted) {
      attempt += 1;
      this.summary.workers.started += 1;
      result = await this.supervisor.runFile(file, snapshotInput, { workerLabel: `rnt:${slot}:${file}:attempt-${attempt}` });

      const infrastructureFailure = Boolean(result.infrastructureError);
      const testFailure = !infrastructureFailure && (result.failed || 0) > 0;
      const mayRetryInfrastructure = infrastructureFailure && infrastructureRetries > 0;
      const mayRetryFile = testFailure && fileRetries > 0;
      if (!mayRetryInfrastructure && !mayRetryFile) break;

      if (mayRetryInfrastructure) infrastructureRetries -= 1;
      if (mayRetryFile) fileRetries -= 1;
      this.summary.workers.restarted += 1;
      await this.context.emit('file:retry', {
        file,
        attempt,
        reason: infrastructureFailure ? 'infrastructure' : 'test-failure',
        infrastructureRetriesRemaining: infrastructureRetries,
        fileRetriesRemaining: fileRetries,
        error: result.infrastructureError || result.failures?.[0] || null,
      }, { fileId: file, workerId: slot, attempt });
      const wait = Math.min(
        this.config.retries.delayMs * Math.pow(this.config.retries.backoff, attempt - 1),
        this.config.retries.maxDelayMs,
      );
      if (wait) await delay(wait, { signal: this.context.signal });
    }

    result ||= {
      file,
      infrastructureError: { name: 'AbortError', message: 'File execution was cancelled.', code: 'RNT_FILE_CANCELLED' },
      passed: 0, failed: 0, skipped: 0, todo: 0, total: 0, tests: [], durationMs: 0,
    };

    if (result.infrastructureError) {
      this.summary.workers.crashed += 1;
      result.infrastructureError = { ...result.infrastructureError, file };
      this.failedFiles.add(file);
    } else {
      if ((result.failed || 0) > 0) this.failedFiles.add(file);
      await this.snapshots.commit(result.snapshotTransaction);
      if (result.coverage) this.coverage.add(result.coverage);
    }
    if (result.stdout || result.stderr) {
      await this.context.emit('output', { file, stdout: result.stdout, stderr: result.stderr, truncated: result.outputTruncated }, { fileId: file, workerId: slot });
    }
    await this.caches?.recordDuration(file, result.durationMs);
    mergeFileResult(this.summary, result);
    await this.context.emit('file:complete', { file, attempt, ...result }, { fileId: file, workerId: slot, attempt });

    if (this.config.bail && ((result.failed || 0) > 0 || result.infrastructureError)) {
      this.bailed = true;
      if (this.config.bailMode === 'all') {
        this.context.abort(Object.assign(new Error(`Bailed after failure in ${file}.`), { code: 'RNT_BAIL', file }));
      }
    }
  }

  async _forwardWorkerEvent(raw) {
    if (!raw || typeof raw.type !== 'string') return;
    await this.context.emit(raw.type, raw.payload || {}, raw.context || {});
  }
}
