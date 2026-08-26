'use strict';
const path = require('node:path');
const { loadConfig } = require('../config');
const { discoverTests } = require('../discovery');
const { schedule } = require('../scheduler');
const { ReporterAggregator } = require('../reporter-aggregator');
const { DotReporter } = require('../reporters/dot');
const { SpecReporter } = require('../reporters/spec');
const { JSONReporter } = require('../reporters/json');
const { JUnitReporter } = require('../reporters/junit');
const { HTMLReporter } = require('../reporters/html');
const { watch } = require('../watch');
const { Bench } = require('../bench/bench');
const { Load } = require('../bench/load');
const { collectCoverageOnly } = require('../coverage');

function buildReporters(name, outDir, reporterName) {
  /** @type {any[]} */
  const reps = [];
  if (reporterName === 'dot') { reps.push(new DotReporter()); }
  else if (reporterName === 'spec') { reps.push(new SpecReporter()); }
  else if (reporterName === 'json') { reps.push(new JSONReporter({ outDir })); }
  else if (reporterName === 'junit') { reps.push(new JUnitReporter({ outDir, suiteName: name })); }
  else if (reporterName === 'html') { reps.push(new HTMLReporter({ outDir, suiteName: name })); }
  else {
    // default chain: spec + json
    reps.push(new SpecReporter());
    reps.push(new JSONReporter({ outDir }));
  }
  return reps;
}

/**
 * @param {{command:string, argv:any, cwd:string, exe:string, now:number}} opts
 */
async function runController(opts) {
  const cfg = await loadConfig(opts.cwd, opts.argv.values.config);
  // Merge CLI overrides
  if (typeof opts.argv.values.timeout === 'string') { cfg.timeouts.test = Number(opts.argv.values.timeout); }
  if (typeof opts.argv.values.concurrency === 'string') { cfg.concurrency = opts.argv.values.concurrency; }
  if (typeof opts.argv.values.grep === 'string') { cfg.filters.grep = opts.argv.values.grep; }
  if (typeof opts.argv.values.seed === 'string') { cfg.seed = opts.argv.values.seed; }
  if (opts.argv.values.bail === true) { cfg.bail = true; }
  if (opts.argv.values.coverage === true) { cfg.coverage.enabled = true; }
  if (opts.argv.values.strictNonBlocking === true) { cfg.strictNonBlocking = true; }
  if (opts.argv.values.failOnRealNetwork === true) { cfg.failOnRealNetwork = true; }
  if (opts.argv.values['update-snapshots'] === true || opts.argv.values.update === true) { cfg.snapshots.update = true; }
  if (typeof opts.argv.values.retries === 'string') { cfg.retries = Number(opts.argv.values.retries); }
  if (typeof opts.argv.values.reporter === 'string') { cfg.reporter = opts.argv.values.reporter; }
  if (typeof opts.argv.values.threshold === 'string') { cfg.coverage.threshold = Number(opts.argv.values.threshold); }

  // Commands
  if (opts.command === 'bench') {
    const b = new Bench(cfg);
    await b.run();
    return;
  }
  if (opts.command === 'load') {
    const l = new Load(cfg);
    await l.run();
    return;
  }
  if (opts.command === 'coverage') {
    await collectCoverageOnly(cfg);
    return;
  }

  // Discover tests
  const discovered = await discoverTests(cfg);
  if (opts.argv.values.watch === true || opts.command === 'watch') {
    const reps = buildReporters(cfg.name, cfg.outputDir, cfg.reporter);
    const agg = new ReporterAggregator(reps);
    await watch({ cfg, discovered, reporters: agg });
    return;
  }

  const reps = buildReporters(cfg.name, cfg.outputDir, cfg.reporter);
  const agg = new ReporterAggregator(reps);

  const results = await schedule({ cfg, files: discovered.files, reporters: agg });

  // Exit codes: 0 pass, 1 fail, 2 flaky, 3 config error
  let code = 0;
  if (results.failed > 0) { code = 1; }
  else if (results.flaky > 0) { code = 2; }

  process.exitCode = code;
}

module.exports = { runController };
