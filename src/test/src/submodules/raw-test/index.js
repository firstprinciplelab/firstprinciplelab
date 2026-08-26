
"use strict";

const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const inspector = require("node:inspector");
const { Worker, isMainThread, parentPort, workerData } = require("node:worker_threads");

const { stubTimers, removeIgnoredFields, generateDiff, isPartialMatch, toMatchSnapshot, createMock, mockModule } = require("../utils");

const { generateCoverageReport, benchmark } = require("../helpers");

const { generateDetailedCoverageReport, generateLCOVReport } = require("../coverage/core");
const { generateAdvancedReport } = require("./core");

const { rawAssert } = require("../lib");

const Coverage = require("../coverage");

/* ───────────────────────────────
   Raw-Test: Enhanced Test Runner with Advanced Reporting, Retry, & Lifecycle Hooks
──────────────────────────────── */
class RawTest {
    constructor() {
        this.tests = [];
        this.coverage = new Coverage();
        this.globalBeforeAll = [];
        this.globalBeforeEach = [];
        this.globalAfterEach = [];
        this.globalAfterAll = [];
    }
    beforeAll(fn) {
        this.globalBeforeAll.push(fn);
    }
    beforeEach(fn) {
        this.globalBeforeEach.push(fn);
    }
    afterEach(fn) {
        this.globalAfterEach.push(fn);
    }
    afterAll(fn) {
        this.globalAfterAll.push(fn);
    }
    test(name, fn, options = {}) {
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
            console.error(`\n${failed.length} test(s) failed.`);
        } else {
            console.log("\nAll tests passed.");
        }
        const coverageData = await this.coverage.stop();
        console.log("\n" + generateCoverageReport(coverageData));
        const detailedReport = generateDetailedCoverageReport(coverageData);
        console.log("\nDetailed Coverage Report:");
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

module.exports = RawTest;
