'use strict';

// src/submodules/main/index.js

const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const inspector = require('node:inspector');
const { Worker, isMainThread, parentPort, workerData } = require('node:worker_threads');

/* ───────────────────────────────
   Worker Thread: Execute a single test with lifecycle hooks
──────────────────────────────── */
if (!isMainThread) {
  // Establish a minimal global context.
  globalThis.assert = require('node:assert');
  globalThis.mock = function(fn = () => {}) {
    const calls = [];
    const mockFn = function(...args) {
      calls.push(args);
      return fn.apply(this, args);
    };
    mockFn.calls = calls;
    mockFn.reset = () => { calls.length = 0; };
    return mockFn;
  };
  globalThis.toMatchSnapshot = function(value, snapshotName, update = false) {
    const { toMatchSnapshot } = require('./raw-test');
    toMatchSnapshot(value, snapshotName, update);
  };

  (async () => {
    if (workerData.beforeEach && Array.isArray(workerData.beforeEach)) {
      for (const hookStr of workerData.beforeEach) {
        const hookFn = eval('(' + hookStr + ')');
        await hookFn();
      }
    }
    const fn = eval('(' + workerData.testFunction + ')');
    let timeoutPromise = null;
    if (workerData.timeout && workerData.timeout > 0) {
      timeoutPromise = new Promise((_, reject) => {
        setTimeout(
          () => reject(new Error(`Test "${workerData.testName}" timed out after ${workerData.timeout} ms`)),
          workerData.timeout
        );
      });
    }
    if (timeoutPromise) {
      await Promise.race([fn(), timeoutPromise]);
    } else {
      await fn();
    }
    if (workerData.afterEach && Array.isArray(workerData.afterEach)) {
      for (const hookStr of workerData.afterEach) {
        const hookFn = eval('(' + hookStr + ')');
        await hookFn();
      }
    }
    parentPort.postMessage({ status: 'passed' });
  })().catch(err => {
    parentPort.postMessage({ status: 'failed', error: err.stack || err.toString() });
  });
  return;
}

/* ───────────────────────────────
   Code Coverage via Inspector
──────────────────────────────── */
class Coverage {
  constructor() {
    this.session = new inspector.Session();
    this.session.connect();
  }
  async start() {
    await this.sendCommand('Profiler.enable');
    await this.sendCommand('Profiler.startPreciseCoverage', { callCount: true, detailed: true });
  }
  async stop() {
    let coverageData;
    try {
      coverageData = await this.sendCommand('Profiler.takePreciseCoverage');
    } catch (err) {
      if (err.message.includes('Precise coverage has not been started')) {
        coverageData = { result: [] };
      } else {
        throw err;
      }
    }
    try {
      await this.sendCommand('Profiler.stopPreciseCoverage');
    } catch (e) { }
    await this.sendCommand('Profiler.disable');
    this.session.disconnect();
    return coverageData;
  }
  sendCommand(method, params = {}) {
    return new Promise((resolve, reject) => {
      this.session.post(method, params, (err, result) => {
        if (err) reject(err);
        else resolve(result);
      });
    });
  }
}

/* ───────────────────────────────
   Overall Coverage Report Helper
──────────────────────────────── */
function generateCoverageReport(coverageData) {
  let totalBytes = 0;
  let coveredBytes = 0;
  for (const script of coverageData.result) {
    for (const func of script.functions) {
      for (const range of func.ranges) {
        const rangeLength = range.endOffset - range.startOffset;
        totalBytes += rangeLength;
        if (range.count > 0) {
          coveredBytes += rangeLength;
        }
      }
    }
  }
  const coveragePercent = totalBytes > 0 ? (coveredBytes / totalBytes) * 100 : 0;
  return `Overall Coverage: ${coveragePercent.toFixed(2)}%`;
}

/* ───────────────────────────────
   Detailed Coverage Report & LCOV Generation
──────────────────────────────── */
function generateDetailedCoverageReport(coverageData) {
  const report = [];
  for (const script of coverageData.result) {
    if (script.url && script.url !== '[eval]' && !script.url.startsWith('debug://')) {
      let fileTotal = 0, fileCovered = 0;
      for (const func of script.functions) {
        for (const range of func.ranges) {
          const rangeLength = range.endOffset - range.startOffset;
          fileTotal += rangeLength;
          if (range.count > 0) fileCovered += rangeLength;
        }
      }
      const percentage = fileTotal > 0 ? (fileCovered / fileTotal) * 100 : 0;
      report.push({
        file: script.url,
        coveredBytes: fileCovered,
        totalBytes: fileTotal,
        percentage: percentage.toFixed(2) + '%'
      });
    }
  }
  return report;
}

function getLineNumberFromOffset(content, offset) {
  let line = 1;
  let currentOffset = 0;
  while (true) {
    const index = content.indexOf('\n', currentOffset);
    if (index === -1 || index >= offset) break;
    line++;
    currentOffset = index + 1;
  }
  return line;
}

function generateLCOVReport(coverageData) {
  let lcovOutput = '';
  for (const script of coverageData.result) {
    if (script.url && script.url !== '[eval]' && !script.url.startsWith('debug://')) {
      let fileContent = '';
      try {
        fileContent = fs.readFileSync(script.url, 'utf8');
      } catch (e) {
        continue;
      }
      let totalFunctions = script.functions.length;
      let hitFunctions = 0;
      let functionRecords = '';
      for (const func of script.functions) {
        const offset = func.ranges[0].startOffset;
        const lineNumber = getLineNumberFromOffset(fileContent, offset);
        const functionName = func.functionName || 'anonymous';
        const totalCalls = func.ranges.reduce((sum, r) => sum + (r.count || 0), 0);
        if (totalCalls > 0) hitFunctions++;
        functionRecords += `FN:${lineNumber},${functionName}\n`;
        functionRecords += `FNDA:${totalCalls},${functionName}\n`;
      }
      lcovOutput += `TN:\n`;
      lcovOutput += `SF:${script.url}\n`;
      lcovOutput += functionRecords;
      lcovOutput += `FNF:${totalFunctions}\n`;
      lcovOutput += `FNH:${hitFunctions}\n`;
      lcovOutput += `end_of_record\n`;
    }
  }
  return lcovOutput;
}

/* ───────────────────────────────
   Custom Assertions Library
──────────────────────────────── */
const rawAssert = {
  equal(actual, expected, message) {
    try {
      assert.strictEqual(actual, expected, message);
    } catch (e) {
      throw new Error(`Assertion Failed: Expected ${actual} to equal ${expected}. ${message || ''}`);
    }
  },
  notEqual(actual, expected, message) {
    try {
      assert.notStrictEqual(actual, expected, message);
    } catch (e) {
      throw new Error(`Assertion Failed: Expected ${actual} to not equal ${expected}. ${message || ''}`);
    }
  },
  deepEqual(actual, expected, message) {
    try {
      assert.deepStrictEqual(actual, expected, message);
    } catch (e) {
      throw new Error(`Assertion Failed: Deep equality check failed. ${message || ''}`);
    }
  },
  ok(value, message) {
    try {
      assert.ok(value, message);
    } catch (e) {
      throw new Error(`Assertion Failed: Value is not truthy. ${message || ''}`);
    }
  }
};

/* ───────────────────────────────
   Enhanced Mocking & Snapshot Testing Utilities
──────────────────────────────── */
function createMock(fn = () => {}) {
  const calls = [];
  function mockFn(...args) {
    calls.push(args);
    return fn.apply(this, args);
  }
  mockFn.calls = calls;
  mockFn.reset = () => { calls.length = 0; };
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
    exports: mockImplementation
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
  globalThis.setTimeout = function(fn, delay, ...args) {
    const id = originalSetTimeout(fn, delay, ...args);
    timeouts.push({ id, fn, delay });
    return id;
  };
  globalThis.clearTimeout = function(id) {
    timeouts = timeouts.filter(t => t.id !== id);
    return originalClearTimeout(id);
  };
  globalThis.setInterval = function(fn, delay, ...args) {
    const id = originalSetInterval(fn, delay, ...args);
    intervals.push({ id, fn, delay });
    return id;
  };
  globalThis.clearInterval = function(id) {
    intervals = intervals.filter(i => i.id !== id);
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
    getIntervals: () => intervals
  };
}

function removeIgnoredFields(obj, ignoreKeys) {
  if (Array.isArray(obj)) {
    return obj.map(item => removeIgnoredFields(item, ignoreKeys));
  } else if (obj !== null && typeof obj === 'object') {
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
  const expectedLines = expected.split('\n');
  const receivedLines = received.split('\n');
  let diff = '';
  const maxLines = Math.max(expectedLines.length, receivedLines.length);
  for (let i = 0; i < maxLines; i++) {
    const exp = expectedLines[i] || '';
    const rec = receivedLines[i] || '';
    if (exp !== rec) {
      diff += `- ${exp}\n+ ${rec}\n`;
    } else {
      diff += `  ${exp}\n`;
    }
  }
  return diff;
}

function isPartialMatch(expectedObj, receivedObj) {
  if (typeof expectedObj !== 'object' || expectedObj === null) {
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
  const snapshotDir = path.join(process.cwd(), '__snapshots__');
  if (!fs.existsSync(snapshotDir)) {
    fs.mkdirSync(snapshotDir);
  }
  const snapshotFile = path.join(snapshotDir, snapshotName + '.snap.json');
  const serialized = JSON.stringify(processedValue, null, 2);
  if (fs.existsSync(snapshotFile) && !options.update) {
    const existing = fs.readFileSync(snapshotFile, 'utf8');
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
    fs.writeFileSync(snapshotFile, serialized, 'utf8');
    console.log(`Snapshot saved/updated for "${snapshotName}".`);
  }
}

/* ───────────────────────────────
   Performance Benchmarking Helper
──────────────────────────────── */
async function benchmark(fn, iterations = 10) {
  const times = [];
  for (let i = 0; i < iterations; i++) {
    const start = Date.now();
    await fn();
    const end = Date.now();
    times.push(end - start);
  }
  const total = times.reduce((acc, t) => acc + t, 0);
  const average = total / iterations;
  return { iterations, times, average };
}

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
  beforeAll(fn) { this.globalBeforeAll.push(fn); }
  beforeEach(fn) { this.globalBeforeEach.push(fn); }
  afterEach(fn) { this.globalAfterEach.push(fn); }
  afterAll(fn) { this.globalAfterAll.push(fn); }
  test(name, fn, options = {}) {
    this.tests.push({
      name,
      fn,
      timeout: options.timeout || 0,
      tags: options.tags || [],
      hooks: options.hooks || {},
      retries: options.retries || 0,
      retryDelay: options.retryDelay || 0
    });
  }
  async run(options = {}) {
    console.log('Starting Raw-Test suite with advanced reporting, retry mechanism, and lifecycle hooks...\n');
    let testsToRun = this.tests;
    if (options.filterTags && Array.isArray(options.filterTags)) {
      testsToRun = testsToRun.filter(testObj => testObj.tags.some(tag => options.filterTags.includes(tag)));
      if (testsToRun.length === 0) {
        console.log('No tests match the provided tag filters.');
        return;
      }
    }
    for (const hook of this.globalBeforeAll) {
      await hook();
    }
    const testPromises = testsToRun.map(testObj => this.runTestWithRetry(testObj));
    let results;
    if (options.globalTimeout && options.globalTimeout > 0) {
      results = await Promise.race([
        Promise.all(testPromises),
        new Promise((_, reject) =>
          setTimeout(() => reject(new Error(`Global timeout exceeded after ${options.globalTimeout} ms`)),
                     options.globalTimeout)
        )
      ]);
    } else {
      results = await Promise.all(testPromises);
    }
    for (const hook of this.globalAfterAll) {
      await hook();
    }
    const failed = results.filter(r => r.status === 'failed');
    if (failed.length > 0) {
      console.error(`\n${failed.length} test(s) failed.`);
    } else {
      console.log('\nAll tests passed.');
    }
    const coverageData = await this.coverage.stop();
    console.log('\n' + generateCoverageReport(coverageData));
    const detailedReport = generateDetailedCoverageReport(coverageData);
    console.log('\nDetailed Coverage Report:');
    detailedReport.forEach(r => {
      console.log(`File: ${r.file}\n  Covered: ${r.coveredBytes}/${r.totalBytes} bytes (${r.percentage})\n`);
    });
    if (options.lcovReport) {
      const lcov = generateLCOVReport(coverageData);
      console.log('\nLCOV Report:\n' + lcov);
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
            beforeEach: combinedBeforeEach.map(fn => fn.toString()),
            afterEach: combinedAfterEach.map(fn => fn.toString())
          }
        });
        worker.once('message', (msg) => {
          const duration = Date.now() - startTime;
          if (msg.status === 'passed') {
            console.log(`✓ ${testObj.name} (attempt ${attempts}, duration: ${duration} ms)`);
            resolve({ name: testObj.name, status: 'passed', attempts, duration });
          } else {
            console.error(`✗ ${testObj.name} (attempt ${attempts}, duration: ${duration} ms)`);
            console.error(msg.error);
            if (attempts <= testObj.retries) {
              setTimeout(attemptTest, testObj.retryDelay);
            } else {
              resolve({ name: testObj.name, status: 'failed', attempts, duration, error: msg.error });
            }
          }
        });
        worker.once('error', (err) => {
          const duration = Date.now() - startTime;
          console.error(`✗ ${testObj.name} (attempt ${attempts}, duration: ${duration} ms)`);
          console.error(err);
          if (attempts <= testObj.retries) {
            setTimeout(attemptTest, testObj.retryDelay);
          } else {
            resolve({ name: testObj.name, status: 'failed', attempts, duration, error: err.toString() });
          }
        });
      };
      attemptTest();
    });
  }
}

function generateAdvancedReport(results, format) {
  const report = {
    summary: {
      totalTests: results.length,
      passed: results.filter(r => r.status === 'passed').length,
      failed: results.filter(r => r.status === 'failed').length,
      totalDuration: results.reduce((acc, r) => acc + r.duration, 0)
    },
    tests: results
  };
  if (format === 'json') {
    return JSON.stringify(report, null, 2);
  } else if (format === 'xml') {
    let xml = '<?xml version="1.0" encoding="UTF-8"?>\n<report>\n';
    xml += '  <summary>\n';
    xml += `    <totalTests>${report.summary.totalTests}</totalTests>\n`;
    xml += `    <passed>${report.summary.passed}</passed>\n`;
    xml += `    <failed>${report.summary.failed}</failed>\n`;
    xml += `    <totalDuration>${report.summary.totalDuration}</totalDuration>\n`;
    xml += '  </summary>\n';
    xml += '  <tests>\n';
    report.tests.forEach(test => {
      xml += `    <test name="${test.name}">\n`;
      xml += `      <status>${test.status}</status>\n`;
      xml += `      <attempts>${test.attempts}</attempts>\n`;
      xml += `      <duration>${test.duration}</duration>\n`;
      if (test.error) {
        xml += `      <error><![CDATA[${test.error}]]></error>\n`;
      }
      xml += '    </test>\n';
    });
    xml += '  </tests>\n</report>';
    return xml;
  } else if (format === 'html') {
    let html = '<!DOCTYPE html><html><head><meta charset="UTF-8"><title>Raw-Test Report</title></head><body>';
    html += '<h1>Test Report</h1>';
    html += '<h2>Summary</h2>';
    html += `<p>Total Tests: ${report.summary.totalTests}</p>`;
    html += `<p>Passed: ${report.summary.passed}</p>`;
    html += `<p>Failed: ${report.summary.failed}</p>`;
    html += `<p>Total Duration: ${report.summary.totalDuration} ms</p>`;
    html += '<h2>Tests</h2>';
    html += '<table border="1" cellspacing="0" cellpadding="4">';
    html += '<tr><th>Name</th><th>Status</th><th>Attempts</th><th>Duration (ms)</th><th>Error</th></tr>';
    report.tests.forEach(test => {
      html += `<tr><td>${test.name}</td><td>${test.status}</td><td>${test.attempts}</td><td>${test.duration}</td><td>${test.error || ''}</td></tr>`;
    });
    html += '</table></body></html>';
    return html;
  } else {
    let text = 'Test Report\n';
    text += `Total Tests: ${report.summary.totalTests}\n`;
    text += `Passed: ${report.summary.passed}\n`;
    text += `Failed: ${report.summary.failed}\n`;
    text += `Total Duration: ${report.summary.totalDuration} ms\n`;
    report.tests.forEach(test => {
      text += `${test.name} - ${test.status} (Attempts: ${test.attempts}, Duration: ${test.duration} ms)\n`;
      if (test.error) text += `  Error: ${test.error}\n`;
    });
    return text;
  }
}

/* ───────────────────────────────
   Public API Exports
──────────────────────────────── */
const rawTestInstance = new RawTest();
module.exports = {
  test: (name, fn, options) => { rawTestInstance.test(name, fn, options); },
  run: async (options) => { await rawTestInstance.run(options); },
  beforeAll: (fn) => rawTestInstance.beforeAll(fn),
  beforeEach: (fn) => rawTestInstance.beforeEach(fn),
  afterEach: (fn) => rawTestInstance.afterEach(fn),
  afterAll: (fn) => rawTestInstance.afterAll(fn),
  assert: rawAssert,
  mock: createMock,
  mockModule,
  stubTimers,
  toMatchSnapshot,
  benchmark,
  generateDetailedCoverageReport,
  generateLCOVReport
};
