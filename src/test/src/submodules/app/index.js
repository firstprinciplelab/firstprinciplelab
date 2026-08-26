"use strict";

//  src/submodules/app/index.js

const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const inspector = require("node:inspector");
const { Worker, isMainThread, parentPort, workerData } = require("node:worker_threads");

const { stubTimers, removeIgnoredFields, generateDiff, isPartialMatch, toMatchSnapshot, createMock, mockModule } = require("../utils");

const { generateCoverageReport, benchmark } = require("../helpers");

const { generateDetailedCoverageReport, generateLCOVReport } = require("../coverage/core");
const { generateAdvancedReport } = require("./core");

const { rawAssert } = require("../lib/assertion");
const { printSnapshotSummary } = require("../lib/snapshot");
const Coverage = require("../coverage");
const Colors = require("../lib/colors");

// Snapshot summary counters
let _snapshotSummary = { created: 0, matched: 0, updated: 0, failed: 0 };
/* ───────────────────────────────
   Worker Thread: Execute a single test with lifecycle hooks
──────────────────────────────── */
if (!isMainThread) {
    // Establish a minimal global context.
    globalThis.assert = require("node:assert");
    globalThis.mock = function (fn = () => {}) {
        const calls = [];
        const mockFn = function (...args) {
            calls.push(args);
            return fn.apply(this, args);
        };
        mockFn.calls = calls;
        mockFn.reset = () => {
            calls.length = 0;
        };
        return mockFn;
    };
    globalThis.toMatchSnapshot = function (value, snapshotName, update = false) {
        const { toMatchSnapshot } = require("../raw-test");
        toMatchSnapshot(value, snapshotName, update);
    };

    (async () => {
        if (workerData.beforeEach && Array.isArray(workerData.beforeEach)) {
            for (const hookStr of workerData.beforeEach) {
                const hookFn = eval("(" + hookStr + ")");
                await hookFn();
            }
        }
        const fn = eval("(" + workerData.testFunction + ")");
        let timeoutPromise = null;
        if (workerData.timeout && workerData.timeout > 0) {
            timeoutPromise = new Promise((_, reject) => {
                setTimeout(() => reject(new Error(`Test "${workerData.testName}" timed out after ${workerData.timeout} ms`)), workerData.timeout);
            });
        }
        if (timeoutPromise) {
            await Promise.race([fn(), timeoutPromise]);
        } else {
            await fn();
        }
        if (workerData.afterEach && Array.isArray(workerData.afterEach)) {
            for (const hookStr of workerData.afterEach) {
                const hookFn = eval("(" + hookStr + ")");
                await hookFn();
            }
        }
        parentPort.postMessage({ status: "passed" });
    })().catch((err) => {
        parentPort.postMessage({ status: "failed", error: err.stack || err.toString() });
    });
    return;
}

/* ───────────────────────────────
   Raw-Test: Enhanced Test Runner with Advanced Reporting, Retry, & Lifecycle Hooks
──────────────────────────────── */
class RawTest {
    constructor() {
        this.rootSuite = { name: "", tests: [], suites: [], hooks: { beforeAll: [], beforeEach: [], afterEach: [], afterAll: [] }, skip: false, only: false };
        this.currentSuite = this.rootSuite;
        this.coverage = new inspector.Session(); // placeholder for Coverage implementation
        this.tests = [];
        this.coverage = new Coverage();
        this.globalBeforeAll = [];
        this.globalBeforeEach = [];
        this.globalAfterEach = [];
        this.globalAfterAll = [];
    }

    // internal test runner with suite hooks
    _runTestWithRetry(testObj) {
        return new Promise((resolve) => {
            let attempts = 0;
            const runAttempt = () => {
                attempts++;
                // combine hooks: suite-level then global
                const beforeAllFns = [...testObj.hooks.beforeAll];
                const beforeEachFns = [...this.globalBeforeEach, ...testObj.hooks.beforeEach];
                const afterEachFns = [...testObj.hooks.afterEach, ...this.globalAfterEach];
                const afterAllFns = [...testObj.hooks.afterAll];
                // execute via worker as before, injecting hooks arrays
                /* ... existing worker logic ... */
            };
            runAttempt();
        });
    }

    // Suite context helpers
    _pushSuite(name) {
        this.suiteContexts.push({ name, beforeAll: [], beforeEach: [], afterEach: [], afterAll: [] });
    }
    _popSuite() {
        this.suiteContexts.pop();
    }
    _currentSuite() {
        if (!this.suiteContexts.length) {
            // ensure global context at root
            if (!this._globalContext) this._globalContext = { name: "", beforeAll: this.globalBeforeAll, beforeEach: this.globalBeforeEach, afterEach: this.globalAfterEach, afterAll: this.globalAfterAll };
            return this._globalContext;
        }
        return this.suiteContexts[this.suiteContexts.length - 1];
    }

    describe(name, fn) {
        this._addSuite(name, fn, { only: false, skip: false });
    }
    suite(name, fn) {
        this.describe(name, fn);
    }
    // describe.only(name, fn) { this._addSuite(name, fn, {only:true,skip:false}); }
    // describe.skip(name, fn) { this._addSuite(name, fn, {only:false,skip:true}); }

    // ... suite/test definitions omitted for brevity ...
    //   async run(options = {}) {
    //     const results = [];
    //     // ... test execution logic generates results array ...
    //     // Reporters
    //     const reps = options.reporters || ['pretty'];
    //     for(const r of reps) {
    //       let name = r, opts = options;
    //       if(typeof r==='object') { name = r.name; opts = r.options||{}; }
    //       const repFn = builtInReporters[name] || require(name);
    //       if(typeof repFn==='function') await repFn(results, opts);
    //     }
    //     // Print snapshot summary last
    //     printSnapshotSummary();
    //   }

    async runner(options = {}) {
        const results = [];
        // ... test execution logic generates results array ...
        // Reporters
        const reps = options.reporters || ["pretty"];
        for (const r of reps) {
            let name = r,
                opts = options;
            if (typeof r === "object") {
                name = r.name;
                opts = r.options || {};
            }
            const repFn = builtInReporters[name] || require(name);
            if (typeof repFn === "function") await repFn(results, opts);
        }
        // Print snapshot summary last
        printSnapshotSummary();
        // CI-friendly JSON summary and exit code
        if (process.env.CI === "1" || options.ci) {
            const testSummary = {
                tests: {
                    total: results.length,
                    passed: results.filter((r) => r.status === "passed").length,
                    failed: results.filter((r) => r.status === "failed").length,
                },
                snapshots: _snapshotSummary,
            };
            console.log("CI_SUMMARY_JSON_START");
            console.log(JSON.stringify(testSummary));
            console.log("CI_SUMMARY_JSON_END");
        }
        // Exit non-zero if any tests or snapshots failed
        const failedTests = results.filter((r) => r.status === "failed").length;
        const failedSnapshots = _snapshotSummary.failed;
        if (failedTests > 0 || failedSnapshots > 0) process.exit(1);
    }

    _suiteAdd(name, fn, opt) {
        const parent = this.currentSuite;
        const suite = { name, tests: [], suites: [], hooks: { beforeAll: [], beforeEach: [], afterEach: [], afterAll: [] }, skip: opt.skip, only: opt.only };
        parent.suites.push(suite);
        this.currentSuite = suite;
        fn();
        this.currentSuite = parent;
    }
    _addSuite(name, fn, opt) {
        const parent = this.currentSuite;
        const suite = {
            name,
            tests: [],
            suites: [],
            hooks: {
                beforeAll: [],
                beforeEach: [],
                afterEach: [],
                afterAll: [],
            },
            skip: opt.skip,
            only: opt.only,
        };

        // Auto‑restore spies when this suite finishes
        suite.hooks.afterAll.push(() => {
            clearSpies();
        });

        parent.suites.push(suite);
        this.currentSuite = suite;
        fn();
        this.currentSuite = parent;
    }
    beforeAll(fn) {
        this.currentSuite.hooks.beforeAll.push(fn);
    }
    beforeEach(fn) {
        this.currentSuite.hooks.beforeEach.push(fn);
    }
    afterEach(fn) {
        this.currentSuite.hooks.afterEach.push(fn);
    }
    afterAll(fn) {
        this.currentSuite.hooks.afterAll.push(fn);
    }

    _collect(suite, parents, phooks, out) {
        const hooks = {
            beforeAll: [...phooks.beforeAll, ...suite.hooks.beforeAll],
            beforeEach: [...phooks.beforeEach, ...suite.hooks.beforeEach],
            afterEach: [...suite.hooks.afterEach, ...phooks.afterEach],
            afterAll: [...suite.hooks.afterAll, ...phooks.afterAll],
        };
        for (const t of suite.tests) {
            out.push(Object.assign({ name: [...parents, suite.name, t.name].filter(Boolean).join(" "), timeout: t.timeout, skip: t.skip, only: t.only, retries: t.retries, retryDelay: t.retryDelay, hooks }, t));
        }
        for (const s of suite.suites) this._collect(s, [...parents, suite.name], hooks, out);
    }

    async _execute(test) {
        for (const h of test.hooks.beforeAll) await h();
        const start = Date.now();
        let status = "passed",
            error = null;
        try {
            for (const h of test.hooks.beforeEach) await h();
            await test.fn();
            for (const h of test.hooks.afterEach) await h();
        } catch (err) {
            status = "failed";
            error = err;
        }
        for (const h of test.hooks.afterAll) await h();
        return { name: test.name, status, duration: Date.now() - start, error };
    }
    // beforeAll(fn) {
    //     this.globalBeforeAll.push(fn);
    // }
    // beforeEach(fn) {
    //     this.globalBeforeEach.push(fn);
    // }
    // afterEach(fn) {
    //     this.globalAfterEach.push(fn);
    // }
    // afterAll(fn) {
    //     this.globalAfterAll.push(fn);
    // }
    aTest(name, fn, options = {}) {
        this.tests.push({
            name,
            fn,
            timeout: options.timeout || 0,
            tags: options.tags || [],
            hooks: options.hooks || {},
            retries: options.retries || 0,
            retryDelay: options.retryDelay || 0,
        });
    }

    test(name, fn, options = {}) {
        this.currentSuite.tests.push(
            Object.assign(
                {
                    name,
                    fn,
                    timeout: options.timeout || 0,
                    skip: options.skip || this.currentSuite.skip,
                    only: options.only || this.currentSuite.only,
                    retries: options.retries || 0,
                    retryDelay: options.retryDelay || 0,
                    hooks: JSON.parse(JSON.stringify(this.currentSuite.hooks)),
                },
                options
            )
        );
    }

    each(table) {
        return (name, fn, opts) => {
            table.forEach((row, i) => {
                const title = name.replace(/\$\{?(.+?)\}?/g, (_, k) => (row && row[k] != null ? row[k] : row)) + ` [${i}]`;
                this.test(title, () => fn(row), opts);
            });
        };
    }
    it(name, fn, opts) {
        this.test(name, fn, opts);
    }

    async runs(options = {}) {
        const flat = [];
        this._collect(this.rootSuite, [], this.rootSuite.hooks, flat);
        let toRun = flat.filter((t) => !t.skip);
        const onlys = toRun.filter((t) => t.only);
        if (onlys.length) toRun = onlys;

        const results = [];
        for (const t of toRun) {
            results.push(await this._execute(t));
        }

        // coverage enforcement
        const cov = await this.coverage.stop();
        if (options.coverageThreshold != null) {
            let total = 0,
                covered = 0;
            for (const s of cov.result)
                for (const f of s.functions)
                    for (const r of f.ranges) {
                        const len = r.endOffset - r.startOffset;
                        total += len;
                        if (r.count > 0) covered += len;
                    }
            const pct = total ? (covered / total) * 100 : 0;
            if (pct < options.coverageThreshold) {
                console.error(`Coverage ${pct.toFixed(2)}% < threshold ${options.coverageThreshold}%`);
                process.exit(1);
            }
        }

        // reporters
        const reps = options.reporters || ["pretty"];
        for (const r of reps) {
            let name, opts;
            if (typeof r === "string") {
                name = r;
                opts = options;
            } else if (typeof r === "object" && r.name) {
                name = r.name;
                opts = r.options || {};
            } else continue;

            const repFn =
                builtInReporters[name] ||
                (() => {
                    try {
                        return require(name);
                    } catch (e) {
                        console.error(`Reporter '${name}' not found`);
                    }
                })();

            if (typeof repFn === "function") {
                await repFn(results, opts);
            } else {
                console.error(`Invalid reporter '${name}'`);
            }
        }
    }
    async run(options = {}) {
        console.log("Starting Raw-Test suite with advanced reporting, retry mechanism, and lifecycle hooks...\n");
        let testsToRun = this.tests;
        if (options.filterTags && Array.isArray(options.filterTags)) {
            testsToRun = testsToRun.filter((testObj) => testObj.tags.some((tag) => options.filterTags.includes(tag)));
            if (testsToRun.length === 0) {
                console.log("No tests match the provided tag filters.");
                return;
            }
        }
        for (const hook of this.globalBeforeAll) {
            await hook();
        }
        const testPromises = testsToRun.map((testObj) => this.runTestWithRetry(testObj));
        let results;
        if (options.globalTimeout && options.globalTimeout > 0) {
            results = await Promise.race([Promise.all(testPromises), new Promise((_, reject) => setTimeout(() => reject(new Error(`Global timeout exceeded after ${options.globalTimeout} ms`)), options.globalTimeout))]);
        } else {
            results = await Promise.all(testPromises);
        }
        for (const hook of this.globalAfterAll) {
            await hook();
        }
        const failed = results.filter((r) => r.status === "failed");
        if (failed.length > 0) {
            console.log(Colors.Red(`\n${failed.length} test(s) failed.`));
        } else {
            console.log(Colors.Green("\nAll tests passed."));
        }
        const coverageData = await this.coverage.stop();
        console.log("\n" + generateCoverageReport(coverageData));
        const detailedReport = generateDetailedCoverageReport(coverageData);
        console.log(Colors.format("{bold gradient=#22d3ee,#9333ea \nDetailed Coverage Report:}"));
        //"\nDetailed Coverage Report:");
        detailedReport.forEach((r) => {
            console.log(`File: ${r.file}\n  Covered: ${r.coveredBytes}/${r.totalBytes} bytes (${r.percentage})\n`);
        });
        if (options.lcovReport) {
            const lcov = generateLCOVReport(coverageData);
            console.log("\nLCOV Report:\n" + lcov);
        }
        if (options.reportFormat) {
            const advancedReport = generateAdvancedReport(results, options.reportFormat);
            console.log("\nAdvanced Report:\n" + advancedReport);
        }
    }
    runTestWithRetry(testObj) {
        return new Promise((resolve) => {
            let attempts = 0;
            const attemptTest = () => {
                attempts++;
                const startTime = Date.now();
                const combinedBeforeEach = this.globalBeforeEach.slice();
                if (testObj.hooks.beforeEach) {
                    if (Array.isArray(testObj.hooks.beforeEach)) {
                        combinedBeforeEach.push(...testObj.hooks.beforeEach);
                    } else {
                        combinedBeforeEach.push(testObj.hooks.beforeEach);
                    }
                }
                const combinedAfterEach = this.globalAfterEach.slice();
                if (testObj.hooks.afterEach) {
                    if (Array.isArray(testObj.hooks.afterEach)) {
                        combinedAfterEach.push(...testObj.hooks.afterEach);
                    } else {
                        combinedAfterEach.push(testObj.hooks.afterEach);
                    }
                }
                const worker = new Worker(__filename, {
                    workerData: {
                        testName: testObj.name,
                        testFunction: testObj.fn.toString(),
                        timeout: testObj.timeout,
                        beforeEach: combinedBeforeEach.map((fn) => fn.toString()),
                        afterEach: combinedAfterEach.map((fn) => fn.toString()),
                    },
                });
                worker.once("message", (msg) => {
                    const duration = Date.now() - startTime;
                    if (msg.status === "passed") {
                        console.log(`✓ ${testObj.name} (attempt ${attempts}, duration: ${duration} ms)`);
                        resolve({ name: testObj.name, status: "passed", attempts, duration });
                    } else {
                        console.error(`✗ ${testObj.name} (attempt ${attempts}, duration: ${duration} ms)`);
                        console.error(msg.error);
                        if (attempts <= testObj.retries) {
                            setTimeout(attemptTest, testObj.retryDelay);
                        } else {
                            resolve({ name: testObj.name, status: "failed", attempts, duration, error: msg.error });
                        }
                    }
                });
                worker.once("error", (err) => {
                    const duration = Date.now() - startTime;
                    console.error(`✗ ${testObj.name} (attempt ${attempts}, duration: ${duration} ms)`);
                    console.error(err);
                    if (attempts <= testObj.retries) {
                        setTimeout(attemptTest, testObj.retryDelay);
                    } else {
                        resolve({ name: testObj.name, status: "failed", attempts, duration, error: err.toString() });
                    }
                });
            };
            attemptTest();
        });
    }
}

/* ───────────────────────────────
   Public API Exports
──────────────────────────────── */
const rawTestInstance = new RawTest();
// bind the instance methods
const describe = rawTestInstance.describe.bind(rawTestInstance);
const test = rawTestInstance.test.bind(rawTestInstance);
const it = rawTestInstance.it.bind(rawTestInstance);

// now attach modifiers
describe.only = (name, fn) => rawTestInstance._addSuite(name, fn, { only: true, skip: false });
describe.skip = (name, fn) => rawTestInstance._addSuite(name, fn, { only: false, skip: true });

test.only = (name, fn, opts) => rawTestInstance.test(name, fn, { ...opts, only: true });
test.skip = (name, fn, opts) => rawTestInstance.test(name, fn, { ...opts, skip: true });
test.each = RawTest.prototype.each;
it.only = test.only;
it.skip = test.skip;

module.exports = {
    colors: require("../lib/colors"),
    test: (name, fn, options) => {
        rawTestInstance.test(name, fn, options);
    },
    run: async (options) => {
        await rawTestInstance.run(options);
    },
    beforeAll: (fn) => rawTestInstance.beforeAll(fn),
    beforeEach: (fn) => rawTestInstance.beforeEach(fn),
    afterEach: (fn) => rawTestInstance.afterEach(fn),
    afterAll: (fn) => rawTestInstance.afterAll(fn),
    assert: rawAssert,
    mock: createMock,
    it,
    describe,
    suite: (name, fn) => rawTestInstance._addSuite(name, fn, { only: false, skip: false }),
    each: RawTest.prototype.each,
    // spy: createSpy,
    // deepSpy: createDeepSpy,
    mockModule,
    stubTimers,
    toMatchSnapshot,
    benchmark,
    generateDetailedCoverageReport,
    generateLCOVReport,
  
};
