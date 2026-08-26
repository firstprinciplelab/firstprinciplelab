'use strict';

import { DirectoryWatcher } from './DirectoryWatcher.mjs';
import { PollingWatcher } from './PollingWatcher.mjs';
import { FileDiscovery } from '../discovery/FileDiscovery.mjs';
import { DependencyGraph } from '../discovery/DependencyGraph.mjs';

export class WatchController {
  constructor(application) {
    this.application = application;
    this.config = application.config;
    this.controller = new AbortController();
    this.running = false;
    this.pending = null;
    this.watcher = null;
    this.processing = Promise.resolve();
    this.timer = null;
    this.changed = new Set();
  }

  async start() {
    const discovery = new FileDiscovery(this.config);
    let files = (await discovery.discover({ signal: this.controller.signal })).files;
    let graph = await new DependencyGraph().build(files, { signal: this.controller.signal });
    await this._run(files);

    this.watcher = this.config.watch.usePolling
      ? await new PollingWatcher(this.config.rootDir, { interval: this.config.watch.pollingIntervalMs, signal: this.controller.signal }).start()
      : await new DirectoryWatcher(this.config.rootDir, { signal: this.controller.signal }).start();

    const flush = () => {
      if (this.controller.signal.aborted || !this.changed.size) return;
      const changed = Array.from(this.changed);
      this.changed.clear();
      this.processing = this.processing.then(async () => {
        const rediscovered = await discovery.discover({ signal: this.controller.signal });
        files = rediscovered.files;
        graph = await new DependencyGraph().build(files, { signal: this.controller.signal });
        const selected = this.config.watch.impactedOnly ? graph.impacted(changed) : files;
        if (this.config.watch.clearScreen && process.stdout.isTTY) process.stdout.write('\x1bc');
        await this._run(selected.length ? selected : files);
      }).catch(async (error) => {
        if (error?.name !== 'AbortError' && !this.controller.signal.aborted) {
          await this.application.context.emit('diagnostic', { type: 'watch:error', error: { name: error.name, message: error.message, stack: error.stack } });
        }
      });
    };

    try {
      for await (const event of this.watcher) {
        if (event.eventType === 'error') {
          await this.application.context.emit('diagnostic', { type: 'watch:filesystem-error', file: event.file, error: event.error?.message });
          continue;
        }
        this.changed.add(event.file);
        clearTimeout(this.timer);
        this.timer = setTimeout(flush, this.config.watch.debounceMs);
      }
    } finally {
      if (this.timer) {
        clearTimeout(this.timer);
        this.timer = null;
        flush();
      }
      await this.processing;
      this.watcher?.close();
    }
  }

  async _run(files) {
    if (this.running) {
      this.pending = Array.from(new Set([...(this.pending || []), ...files]));
      return;
    }
    this.running = true;
    try {
      await this.application.run({ files });
    } finally {
      this.running = false;
      if (this.pending && !this.controller.signal.aborted) {
        const pending = this.pending;
        this.pending = null;
        await this._run(pending);
      }
    }
  }

  stop(reason = new Error('Watch stopped.')) {
    if (!this.controller.signal.aborted) this.controller.abort(reason);
    clearTimeout(this.timer);
    this.timer = null;
    this.watcher?.close();
  }
}
