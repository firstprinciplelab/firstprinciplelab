
"use strict";

// src/submodules/lib/snapshot.js

const fs = require("node:fs");
const path = require("node:path");

const assert = require("node:assert");
const inspector = require("node:inspector");
const readline = require("node:readline");
const { Worker, isMainThread, parentPort, workerData } = require("node:worker_threads");
// Snapshot summary counters
let summary = { created: 0, matched: 0, updated: 0, failed: 0 };
let _snapshotSummary = { created: 0, matched: 0, updated: 0, failed: 0 };

function promptYesNo(question) {
    return new Promise((resolve) => {
        const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
        rl.question(question + " (y/N) ", (answer) => {
            rl.close();
            resolve(/^y(es)?$/i.test(answer));
        });
    });
}

function toMatchSnapshot(value, snapshotName, options = {}) {
    const updateAll = process.env.UPDATE_SNAPSHOTS === "1" || options.update;
    const ignoreKeys = options.ignore || [];
    const partial = options.partial || false;
    let processed = value;
    if (ignoreKeys.length) {
        function removeIgnored(obj) {
            if (Array.isArray(obj)) return obj.map(removeIgnored);
            if (obj && typeof obj === "object") {
                const out = {};
                for (const k in obj) if (!ignoreKeys.includes(k)) out[k] = removeIgnored(obj[k]);
                return out;
            }
            return obj;
        }
        processed = removeIgnored(value);
    }
    const dir = path.join(process.cwd(), "__snapshots__");
    if (!fs.existsSync(dir)) fs.mkdirSync(dir);
    const file = path.join(dir, snapshotName + ".snap.json");
    const serialized = JSON.stringify(processed, null, 2);
    if (!fs.existsSync(file)) {
        fs.writeFileSync(file, serialized, "utf8");
        console.log(`Snapshot created: ${snapshotName}`);
        _snapshotSummary.created++;
        return;
    }
    const existing = fs.readFileSync(file, "utf8");
    if (existing === serialized) {
        _snapshotSummary.matched++;
        return;
    }
    if (updateAll) {
        fs.writeFileSync(file, serialized, "utf8");
        console.log(`Snapshot updated: ${snapshotName}`);
        _snapshotSummary.updated++;
        return;
    }
    if (process.stdin.isTTY) {
        console.log(`Snapshot mismatch for "${snapshotName}".`);
        console.log("--- Expected");
        console.log(existing);
        console.log("+++ Received");
        console.log(serialized);
        promptYesNo("Update snapshot?").then((ok) => {
            if (ok) {
                fs.writeFileSync(file, serialized, "utf8");
                console.log(`Snapshot updated: ${snapshotName}`);
                _snapshotSummary.updated++;
            } else {
                console.error(`Snapshot mismatch for ${snapshotName}`);
                _snapshotSummary.failed++;
                throw new Error(`Snapshot mismatch for "${snapshotName}"`);
            }
        });
    } else {
        console.error(`Snapshot mismatch for ${snapshotName}`);
        _snapshotSummary.failed++;
        throw new Error(`Snapshot mismatch for "${snapshotName}"`);
    }
}

function printSnapshotSummary() {
    console.log(`\nSnapshot Summary: created=${_snapshotSummary.created}, matched=${_snapshotSummary.matched}, updated=${_snapshotSummary.updated}, failed=${_snapshotSummary.failed}`);
}

// Built-in reporters
const builtInReporters = {
    pretty(results) {
        console.log("\nTest Summary:");
        results.forEach((r) => {
            const mark = r.status === "passed" ? "✓" : "✗";
            console.log(`${mark} ${r.name}` + (r.error ? ` - ${r.error.message || r.error}` : ""));
        });
    },
    json(results) {
        console.log(JSON.stringify({ summary: { total: results.length, passed: results.filter((r) => r.status === "passed").length, failed: results.filter((r) => r.status === "failed").length }, tests: results }, null, 2));
    },
    tap(results) {
        console.log("TAP version 13");
        console.log(`1..${results.length}`);
        results.forEach((r, i) => {
            const ok = r.status === "passed";
            console.log(`${ok ? "ok" : "not ok"} ${i + 1} - ${r.name}`);
            if (r.error) console.log(`  # ${r.error.stack || r.error}`);
        });
    },
    junit(results) {
        let xml = '<?xml version="1.0" encoding="UTF-8"?>\n<testsuites>';
        xml += `<testsuite tests="${results.length}" failures="${results.filter((r) => r.status === "failed").length}">`;
        results.forEach((r) => {
            xml += `<testcase name="${r.name}">`;
            if (r.status === "failed") xml += `<failure><![CDATA[${r.error.stack || r.error}]]></failure>`;
            xml += "</testcase>";
        });
        xml += "</testsuite></testsuites>";
        console.log(xml);
    },
    html(results, opts) {
        const rows = results
            .map(
                (r) => `
        <tr>
          <td>${r.name}</td>
          <td>${r.status}</td>
          <td>${r.duration || ""}</td>
          <td>${r.error ? r.error.message.replace(/</g, "&lt;") : ""}</td>
        </tr>`
            )
            .join("");
        const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Test Report</title></head><body>
        <h1>Test Report</h1>
        <table border="1" cellpadding="4" cellspacing="0">
          <tr><th>Name</th><th>Status</th><th>Duration(ms)</th><th>Error</th></tr>${rows}
        </table>
      </body></html>`;
        const outPath = opts && opts.htmlReportPath ? path.resolve(process.cwd(), opts.htmlReportPath) : path.resolve(process.cwd(), "test-report.html");
        fs.writeFileSync(outPath, html, "utf8");
        console.log(`HTML report written to ${outPath}`);
    },
};

function registerReporter(name, fn) {
    builtInReporters[name] = fn;
}
module.exports = { toMatchSnapshot, printSnapshotSummary, registerReporter, builtInReporters, promptYesNo };
