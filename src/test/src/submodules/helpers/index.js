'use strict';

const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const inspector = require('node:inspector');
const { Worker, isMainThread, parentPort, workerData } = require('node:worker_threads');

const Colors = require('../lib/colors');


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



    const message = `${Colors.format("{bold gradient=#22d3ee,#9333ea Overall Coverage:}")} ${Colors.Green(coveragePercent.toFixed(2) + "%")}\n`;
    return message;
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

module.exports = {
    generateCoverageReport,
    benchmark
}
