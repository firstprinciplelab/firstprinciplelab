'use strict';

import { formatCoverageText, formatLcov, CoverageMerger } from '../coverage/index.mjs';
import { benchmark as runBenchmark } from '../cli/commands/bench.mjs';

export async function benchmark(options = {}) { return runBenchmark(options); }

export async function generateDetailedCoverageReport(input, options = {}) {
  if (input && Array.isArray(input.files) && input.summary) return formatCoverageText(input);
  const configuration = options.configuration || {
    rootDir: options.rootDir || process.cwd(),
    coverage: {
      include: options.include || ['**/*.js', '**/*.mjs', '**/*.cjs'],
      exclude: options.exclude || ['**/*.test.*', '**/*.spec.*', '**/node_modules/**'],
      outputDir: options.outputDir || 'coverage/rawnode-test',
      reporters: options.reporters || [],
      thresholds: options.thresholds || { lines: 0, functions: 0, ranges: 0 },
    },
  };
  const merger = new CoverageMerger(configuration);
  if (Array.isArray(input)) for (const entry of input) merger.add(entry);
  else if (input) merger.add(input);
  const report = await merger.report();
  return options.object === true ? report : formatCoverageText(report);
}

export async function generateLCOVReport(input, options = {}) {
  if (input && Array.isArray(input.files) && input.summary) return formatLcov(input);
  const report = await generateDetailedCoverageReport(input, { ...options, object: true });
  return formatLcov(report);
}
