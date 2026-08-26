'use strict';
import fs from "node:fs";
import path from "node:path";
import { EventEmitter } from "node:events";


// src/submodules/plugins/fs-watch-file-polling-strategy-plugin/index.js
// moved import for fs// moved import for path
// moved import for { EventEmitter }

class FsWatchFilePollingStrategyPlugin extends EventEmitter {
    constructor(options = {}) {
        super();
        this.name = 'FsWatchFilePollingStrategy';
        this.pollInterval = options.pollInterval || 5007; // Prime number for polling interval
        this.logger = options.logger || { info: console.log, error: console.error, debug: console.log, warn: console.warn };
        this.watchedFiles = new Map(); // filePath -> { watcher: fs.FSWatcher, mtime: Date }
        this.directoryWatcher = null; // To hold the fs.watch for the directory itself (for new/deleted files)
        this.activeWatcher = { close: () => this.stop() }; // The object to be returned by start()
    }


    install(manager) {
    if (manager && typeof manager.setWatcherStrategy === 'function') {
        manager.setWatcherStrategy(this);
    }
    return this;
}


    start(directoryPath, options, changeCallback, errorCallback) {
        this.logger.info(`[${this.name}] Starting to watch directory: ${directoryPath}`, "info");
        this.stop(); // Clear any previous watches by this instance

        const discoverAndWatchFiles = async () => {
            try {
                const files = await fs.promises.readdir(directoryPath);
                const currentFiles = new Set();
                for (const file of files) {
                    const filePath = path.join(directoryPath, file);
                    currentFiles.add(filePath);
                    if (path.extname(file).match(/\.(json|js)$/i) && !this.watchedFiles.has(filePath)) {
                        const stats = await fs.promises.stat(filePath);
                        if (stats.isFile()) {
                            this.logger.debug(`[${this.name}] Adding fs.watchFile for: ${filePath}`);
                            const watcher = fs.watchFile(filePath, { persistent: false, interval: this.pollInterval }, (curr, prev) => {
                                if (curr.mtimeMs !== prev.mtimeMs) {
                                    this.logger.info(`[${this.name}] Change detected by fs.watchFile: ${filePath}`);
                                    changeCallback('change', file); // Simulate eventType, filename
                                }
                            });
                            this.watchedFiles.set(filePath, { watcher, mtime: stats.mtime });
                        }
                    }
                }
                // Unwatch files that no longer exist
                for (const watchedFilePath of this.watchedFiles.keys()) {
                    if (!currentFiles.has(watchedFilePath)) {
                        this.logger.debug(`[${this.name}] Removing fs.watchFile for deleted file: ${watchedFilePath}`);
                        fs.unwatchFile(watchedFilePath); // fs.unwatchFile doesn't take the watcher instance
                        this.watchedFiles.delete(watchedFilePath);
                        changeCallback('rename', path.basename(watchedFilePath)); // Simulate a 'rename' for deletion
                    }
                }
            } catch (err) {
                this.logger.error(`[${this.name}] Error during file discovery/watching: ${err.message}`);
                errorCallback(err);
            }
        };

        discoverAndWatchFiles(); // Initial scan
        // Periodically re-scan directory for new/deleted files (this is the inefficient part for directories)
        // fs.watch on the directory itself is better for new/deleted files.
        // This plugin could use a hybrid: fs.watch on dir for add/remove, fs.watchFile on existing files for changes.
        // For simplicity of this conceptual sketch, the directory re-scan is omitted.
        // A real implementation would need it or rely on fs.watch for directory changes.

        // Using fs.watch for directory-level changes (new files, renames, deletes)
        // This is still subject to fs.watch's own limitations.
        try {
            this.directoryWatcher = fs.watch(directoryPath, {}, (eventType, filename) => {
                this.logger.info(`[${this.name}] Directory event [${eventType}] for: ${filename || 'directory'}`);
                if (filename) {
                    // This could trigger a re-scan or specific handling.
                    // For simplicity, we'll let it just call the main changeCallback, which triggers ConfigManager's reload.
                    // A more sophisticated plugin would differentiate more.
                    changeCallback(eventType, filename);
                    discoverAndWatchFiles(); // Re-scan to pick up new files or stopped watching deleted ones
                }
            });
            this.directoryWatcher.on('error', errorCallback);
        } catch (e) {
            errorCallback(e);
        }


        return this.activeWatcher; // Return the object with a close method
    }

    stop() {
        this.logger.info(`[${this.name}] Stopping all watchers.`);
        if (this.directoryWatcher) {
            this.directoryWatcher.close();
            this.directoryWatcher = null;
        }
        for (const filePath of this.watchedFiles.keys()) {
            fs.unwatchFile(filePath);
        }
        this.watchedFiles.clear();
    }


      installOLD(manager /* , opts */) {
    // Register as the active watcher strategy
    if (manager && typeof manager.setWatcherStrategy === 'function') {
      manager.setWatcherStrategy(this);
      this.logger.info(`[${this.name}] Registered as ConfigManager watcher strategy.`);
    }
    // Stop this strategy on manager close-ish events
    const onClose = () => { try { this.stop(); } catch (_) {} };
    manager.on && manager.on('close', onClose);
    manager.on && manager.on('watcherError', (_e) => {/* could collect metrics here */});
  }

}
export default FsWatchFilePollingStrategyPlugin;

