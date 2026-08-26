"use strict";

// src/submodules/utils/index.js

const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const inspector = require("node:inspector");
const { Worker, isMainThread, parentPort, workerData } = require("node:worker_threads");

/* ───────────────────────────────
   Enhanced Mocking & Snapshot Testing Utilities
──────────────────────────────── */

function parseFlags(argv) {
    const flags = {};
    argv.forEach((arg, i) => {
        if (arg === "--watch") flags.watch = true;
        else if (arg === "--filter" || arg === "-f") flags.filter = argv[++i];
        else if (arg === "--update-snapshots" || arg === "-u") flags.updateSnapshots = true;
        else if (arg.startsWith("--coverage-threshold=")) flags.coverageThreshold = Number(arg.split("=")[1]);
        else if (arg === "--benchmark") flags.benchmark = true;
        else if (arg === "--ci") flags.ci = true;
    });
    return flags;
}
function deepMerge(target, source) {
    for (const key of Object.keys(source)) {
        if (source[key] && typeof source[key] === "object" && !Array.isArray(source[key])) {
            target[key] = deepMerge(target[key] || {}, source[key]);
        } else {
            target[key] = source[key];
        }
    }
    return target;
}
function createMock(fn = () => {}) {
    const calls = [];
    function mockFn(...args) {
        calls.push(args);
        return fn.apply(this, args);
    }
    mockFn.calls = calls;
    mockFn.reset = () => {
        calls.length = 0;
    };
    mockFn.verifyCallCount = (expectedCount) => {
        if (calls.length !== expectedCount) {
            throw new Error(`Expected ${expectedCount} calls, but got ${calls.length}`);
        }
    };
    mockFn.getCalls = () => calls;
    return mockFn;
}

function mockModule(moduleName, mockImplementation) {
    const resolved = require.resolve(moduleName);
    const original = require.cache[resolved] && require.cache[resolved].exports;
    require.cache[resolved] = {
        id: moduleName,
        filename: resolved,
        loaded: true,
        exports: mockImplementation,
    };
    return function restoreModule() {
        delete require.cache[resolved];
    };
}

function stubTimers() {
    const originalSetTimeout = globalThis.setTimeout;
    const originalClearTimeout = globalThis.clearTimeout;
    const originalSetInterval = globalThis.setInterval;
    const originalClearInterval = globalThis.clearInterval;
    let timeouts = [];
    let intervals = [];
    globalThis.setTimeout = function (fn, delay, ...args) {
        const id = originalSetTimeout(fn, delay, ...args);
        timeouts.push({ id, fn, delay });
        return id;
    };
    globalThis.clearTimeout = function (id) {
        timeouts = timeouts.filter((t) => t.id !== id);
        return originalClearTimeout(id);
    };
    globalThis.setInterval = function (fn, delay, ...args) {
        const id = originalSetInterval(fn, delay, ...args);
        intervals.push({ id, fn, delay });
        return id;
    };
    globalThis.clearInterval = function (id) {
        intervals = intervals.filter((i) => i.id !== id);
        return originalClearInterval(id);
    };
    return {
        restore: () => {
            globalThis.setTimeout = originalSetTimeout;
            globalThis.clearTimeout = originalClearTimeout;
            globalThis.setInterval = originalSetInterval;
            globalThis.clearInterval = originalClearInterval;
        },
        getTimeouts: () => timeouts,
        getIntervals: () => intervals,
    };
}

function removeIgnoredFields(obj, ignoreKeys) {
    if (Array.isArray(obj)) {
        return obj.map((item) => removeIgnoredFields(item, ignoreKeys));
    } else if (obj !== null && typeof obj === "object") {
        const newObj = {};
        for (let key in obj) {
            if (!ignoreKeys.includes(key)) {
                newObj[key] = removeIgnoredFields(obj[key], ignoreKeys);
            }
        }
        return newObj;
    } else {
        return obj;
    }
}

function generateDiff(expected, received) {
    const expectedLines = expected.split("\n");
    const receivedLines = received.split("\n");
    let diff = "";
    const maxLines = Math.max(expectedLines.length, receivedLines.length);
    for (let i = 0; i < maxLines; i++) {
        const exp = expectedLines[i] || "";
        const rec = receivedLines[i] || "";
        if (exp !== rec) {
            diff += `- ${exp}\n+ ${rec}\n`;
        } else {
            diff += `  ${exp}\n`;
        }
    }
    return diff;
}

function isPartialMatch(expectedObj, receivedObj) {
    if (typeof expectedObj !== "object" || expectedObj === null) {
        return expectedObj === receivedObj;
    }
    for (let key in receivedObj) {
        if (!(key in expectedObj)) return false;
        if (!isPartialMatch(expectedObj[key], receivedObj[key])) return false;
    }
    return true;
}

function toMatchSnapshot(value, snapshotName, options = {}) {
    let processedValue = value;
    if (options.ignore && Array.isArray(options.ignore)) {
        processedValue = removeIgnoredFields(value, options.ignore);
    }
    const snapshotDir = path.join(process.cwd(), "__snapshots__");
    if (!fs.existsSync(snapshotDir)) {
        fs.mkdirSync(snapshotDir);
    }
    const snapshotFile = path.join(snapshotDir, snapshotName + ".snap.json");
    const serialized = JSON.stringify(processedValue, null, 2);
    if (fs.existsSync(snapshotFile) && !options.update) {
        const existing = fs.readFileSync(snapshotFile, "utf8");
        if (options.partial) {
            const expectedObj = JSON.parse(existing);
            if (!isPartialMatch(expectedObj, processedValue)) {
                const diff = generateDiff(existing, serialized);
                throw new Error(`Snapshot partial mismatch for "${snapshotName}".\nDiff:\n${diff}`);
            }
        } else {
            if (existing !== serialized) {
                const diff = generateDiff(existing, serialized);
                throw new Error(`Snapshot mismatch for "${snapshotName}".\nDiff:\n${diff}`);
            }
        }
    } else {
        fs.writeFileSync(snapshotFile, serialized, "utf8");
        console.log(`Snapshot saved/updated for "${snapshotName}".`);
    }
}

module.exports = {
    stubTimers,
    removeIgnoredFields,
    generateDiff,
    isPartialMatch,
    toMatchSnapshot,
    createMock,
    mockModule,
    parseFlags,
    deepMerge,
};
