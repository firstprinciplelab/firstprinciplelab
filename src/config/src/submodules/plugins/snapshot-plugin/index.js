'use strict';
import { createRequire as __createRequire } from 'node:module';
const require = __createRequire(import.meta.url);

import { EventEmitter } from "node:events";


// src/submodules/plugins/snapshot-plugin/index.js
// moved import for { EventEmitter }


// We'll use a simple deep clone for config data.
// If you have deepFreeze in utils.js, it could be used by the manager before snapshotting,
// or the snapshot could freeze its own copy if needed.
// For simplicity, JSON.parse(JSON.stringify()) is a common way to deep clone JSON-compatible objects.
const simpleDeepClone = (obj) => {
    if (typeof obj !== 'object' || obj === null) return obj;
    try {
        return JSON.parse(JSON.stringify(obj));
    } catch (e) {
        // Fallback for objects not serializable by JSON.stringify (e.g. with functions, undefined)
        // For typical config, JSON.stringify should be fine.
        // A more robust deepClone might be needed for complex objects.
        console.warn(`SnapshotPlugin: Could not deep clone object fully using JSON.stringify. Some data types might be lost or altered. Error: ${e.message}`);
        const clone = Array.isArray(obj) ? [] : {};
        for (const key in obj) {
            if (Object.prototype.hasOwnProperty.call(obj, key)) {
                clone[key] = simpleDeepClone(obj[key]);
            }
        }
        return clone;
    }
};


class SnapshotPlugin extends EventEmitter {
    constructor(pluginOptions = {}, managerInstance) {
        super();
        this.manager = managerInstance; // Reference to ConfigManager instance
        this.logger = managerInstance.logger || console; // Use manager's logger
        this.options = {
            maxSnapshots: 10,
            autoSnapshotOnInit: true,
            autoSnapshotOnReload: true,
            ...pluginOptions,
        };
        this.snapshots = []; // Stores { id: string, timestamp: Date, data: Record<string, object> }
        this.nextSnapshotId = 0;

        this.logger.info(`SnapshotPlugin initialized with options: maxSnapshots=${this.options.maxSnapshots}, autoOnInit=${this.options.autoSnapshotOnInit}, autoOnReload=${this.options.autoSnapshotOnReload}`);
    }

    /**
     * Creates a deep clone of the current configuration data.
     * @returns {Record<string, object>} A map of baseName to its raw config data object.
     */
    _captureCurrentConfigData() {
        const capturedData = {};
        if (this.manager && this.manager.configs) {
            for (const key in this.manager.configs) {
                if (Object.prototype.hasOwnProperty.call(this.manager.configs, key)) {
                    const configInstance = this.manager.configs[key];
                    if (configInstance && typeof configInstance.data !== 'undefined') {
                        // Clone the data to ensure the snapshot is a point-in-time copy
                        // and won't be affected by future direct manipulations if data wasn't frozen.
                        capturedData[key] = simpleDeepClone(configInstance.data);
                    }
                }
            }
        }
        return capturedData;
    }

    /**
     * Creates a snapshot of the current configuration state.
     * @param {string} [name] - An optional name for the snapshot.
     * @returns {string|null} The ID of the created snapshot, or null if failed.
     */
    create(name) {
        if (!this.manager._isInitialized) {
            this.logger.warn('SnapshotPlugin: Cannot create snapshot - ConfigManager not initialized.');
            return null;
        }
        if (this.snapshots.length >= this.options.maxSnapshots && this.options.maxSnapshots > 0) {
            this.snapshots.shift(); // Remove the oldest snapshot to maintain the limit
            this.logger.info(`SnapshotPlugin: Max snapshots (${this.options.maxSnapshots}) reached, oldest snapshot removed.`);
        }

        const snapshotId = name || `snapshot_auto_${this.nextSnapshotId++}`;
        const timestamp = new Date();
        const currentConfigData = this._captureCurrentConfigData();

        // If ConfigManager enforces immutability, currentConfigData items are already effectively clones
        // or references to frozen objects. If ConfigManager is mutable, _captureCurrentConfigData's cloning is vital.

        this.snapshots.push({
            id: snapshotId,
            timestamp,
            data: currentConfigData, // This is { baseName1: rawData1, baseName2: rawData2 }
        });
        this.logger.info(`SnapshotPlugin: Configuration snapshot "${snapshotId}" created at ${timestamp.toISOString()}.`);
        this.manager.emit('configSnapshotCreated', { id: snapshotId, timestamp });
        return snapshotId;
    }

    /**
     * Lists available snapshots.
     * @returns {Array<{id: string, timestamp: Date}>}
     */
    list() {
        return this.snapshots.map(s => ({ id: s.id, timestamp: s.timestamp }));
    }

    /**
     * Retrieves the data for a specific snapshot.
     * @param {string|number} idOrIndex - The ID or index of the snapshot. 'latest' for the most recent.
     * @returns {Record<string, object>|null} The snapshot data or null if not found.
     */
    getSnapshotData(idOrIndex) {
        let snapshot;
        if (idOrIndex === 'latest' && this.snapshots.length > 0) {
            snapshot = this.snapshots[this.snapshots.length - 1];
        } else if (typeof idOrIndex === 'string') {
            snapshot = this.snapshots.find(s => s.id === idOrIndex);
        } else if (typeof idOrIndex === 'number' && this.snapshots[idOrIndex]) {
            snapshot = this.snapshots[idOrIndex];
        }
        return snapshot ? simpleDeepClone(snapshot.data) : null; // Return a clone to prevent modification of stored snapshot
    }

    /**
     * Rolls back the ConfigManager's state to a specified snapshot.
     * @param {string|number} idOrIndex - The ID or index of the snapshot to roll back to. 'latest' for the most recent.
     * @returns {boolean} True if rollback was successful, false otherwise.
     */
    rollback(idOrIndex) {
        const snapshotDataToRestore = this.getSnapshotData(idOrIndex); // getSnapshotData already returns a clone

        if (!snapshotDataToRestore) {
            const id = (typeof idOrIndex === 'object' && idOrIndex !== null) ? idOrIndex.id : idOrIndex;
            this.logger.error(`SnapshotPlugin: Snapshot "${id}" not found for rollback.`);
            return false;
        }

        // const snapshotId = (this.snapshots.find(s => s.data === (this.snapshots.find(snap => snap.id === idOrIndex || this.snapshots.indexOf(snap) === idOrIndex || (idOrIndex === 'latest' && this.snapshots.indexOf(snap) === this.snapshots.length -1))?.data))?.id || idOrIndex);


        let snapRec = null;
if (idOrIndex === 'latest') {
  snapRec = this.snapshots[this.snapshots.length - 1] || null;
} else if (typeof idOrIndex === 'string') {
  snapRec = this.snapshots.find(s => s.id === idOrIndex) || null;
} else if (typeof idOrIndex === 'number') {
  snapRec = this.snapshots[idOrIndex] || null;
}

if (!snapRec) {
  this.logger.error(`SnapshotPlugin: Snapshot "${idOrIndex}" not found for rollback.`);
  return false;
}
const snapshotId = snapRec.id;



        this.logger.info(`SnapshotPlugin: Rolling back configuration to snapshot ID "${snapshotId}"...`);
        const newConfigs = {};
        for (const baseName in snapshotDataToRestore) {
            if (Object.prototype.hasOwnProperty.call(snapshotDataToRestore, baseName)) {
                let dataForConfigInstance = snapshotDataToRestore[baseName];
                // If ConfigManager is set to immutable, the restored data should also be (re)frozen.
                // simpleDeepClone used in getSnapshotData ensures we are working with a fresh copy.
                if (this.manager.managerOptions.immutableConfigs) {
                    // Assuming deepFreeze is available through manager or utils
                    dataForConfigInstance = this.manager.utils.deepFreeze(dataForConfigInstance);
                }
                // We need the Config class constructor from the manager
                // newConfigs[baseName] = new this.manager.Config(dataForConfigInstance, {
                //     immutable: this.manager.managerOptions.immutableConfigs
                // });

                const ConfigCtor = this._getConfigCtor();
for (const baseName in snapshotDataToRestore) {
  if (Object.prototype.hasOwnProperty.call(snapshotDataToRestore, baseName)) {
    let dataForConfigInstance = snapshotDataToRestore[baseName];
    if (this.manager.managerOptions && this.manager.managerOptions.immutableConfigs === true) {
      dataForConfigInstance = this._deepFreezeSafe(dataForConfigInstance);
    }
    newConfigs[baseName] = new ConfigCtor(dataForConfigInstance, {
      immutable: this.manager.managerOptions && this.manager.managerOptions.immutableConfigs === true
    });
  }
}

            }
        }
        this.manager.configs = newConfigs; // Replace current configurations
        this.logger.info(`SnapshotPlugin: Configuration successfully rolled back to snapshot ID "${snapshotId}".`);

        // Emit events to notify the application
        this.manager.emit('configRolledBack', { snapshotId, configs: this.manager.configs });
        // Also emit general events so other parts of the app can react as if it was a reload
        this.manager.emit('configLoaded', this.manager.configs);
        this.manager.emit('configReloaded', this.manager.configs); // Or a more specific "configRestored"
        Object.keys(this.manager.configs).forEach(baseName => {
            this.manager.emit('configKeyUpdated', { name: baseName, config: this.manager.configs[baseName] });
        });

        return true;
    }

    /**
     * Install method called by ConfigManager.use()
     * @param {ConfigManager} manager - The ConfigManager instance. (Already passed to constructor)
     * @param {object} pluginOptions - Options for the plugin itself. (Already passed to constructor)
     */
    install(manager /* manager is already this.manager */) {
        // Expose API on the manager instance, e.g., manager.snapshots.create()
        // Ensure 'snapshots' namespace doesn't conflict
        if (manager.snapshots) {
            this.logger.warn("SnapshotPlugin: 'manager.snapshots' already exists. Overwriting with SnapshotPlugin API.");
        }
        manager.snapshots = {
            create: this.create.bind(this),
            list: this.list.bind(this),
            rollback: this.rollback.bind(this),
            getRawSnapshotData: this.getSnapshotData.bind(this) // For inspection/export
        };

        // Set up automatic snapshots based on options
        if (this.options.autoSnapshotOnInit) {
            manager.on('initialized', (configs) => { // 'initialized' or first 'configLoaded'
                if (Object.keys(configs).length > 0) { // Only snapshot if there's something to snapshot
                    this.logger.info('SnapshotPlugin: Auto-creating snapshot after initialization...');
                    this.create('initial_load');
                }
            });
        }
        if (this.options.autoSnapshotOnReload) {
            manager.on('configReloaded', () => {
                this.logger.info('SnapshotPlugin: Auto-creating snapshot after config reload...');
                this.create(`after_reload_${Date.now()}`);
            });
        }
        this.logger.info('SnapshotPlugin installed: API available under manager.snapshots.*');
    }


      _getConfigCtor() {
    // Prefer what the manager exposes; fallback to local require if needed.
    try { return this.manager && this.manager.Config ? this.manager.Config : require('../../config'); }
    catch (_) { return require('../../config'); }
  }

  _deepFreezeSafe(obj) {
    const df = this.manager && this.manager.utils && typeof this.manager.utils.deepFreeze === 'function'
      ? this.manager.utils.deepFreeze
      : (x) => x; // no-op fallback
    return df(obj);
  }


    start() { /* optional no-op for symmetry */ }
  stop()  { /* optional no-op for symmetry */ }


}

export default SnapshotPlugin;

