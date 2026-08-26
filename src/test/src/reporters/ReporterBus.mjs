'use strict';

import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createTerminalStyler } from './TerminalStyler.mjs';
import { SpecReporter } from './SpecReporter.mjs';
import { DotReporter } from './DotReporter.mjs';
import { TapReporter } from './TapReporter.mjs';
import { JsonReporter } from './JsonReporter.mjs';
import { NdjsonReporter } from './NdjsonReporter.mjs';
import { JUnitReporter } from './JUnitReporter.mjs';
import { HtmlReporter } from './HtmlReporter.mjs';
import { SummaryReporter } from './SummaryReporter.mjs';
import { createRedactor } from '../internal/redaction.mjs';
import { serializeError } from '../runtime/errors.mjs';

const BUILTINS = Object.freeze({
  spec: SpecReporter,
  pretty: SpecReporter,
  default: SpecReporter,
  dot: DotReporter,
  tap: TapReporter,
  json: JsonReporter,
  ndjson: NdjsonReporter,
  junit: JUnitReporter,
  html: HtmlReporter,
  summary: SummaryReporter,
});

async function loadCustom(specifier, rootDir) {
  const target = specifier.startsWith('.') || path.isAbsolute(specifier)
    ? pathToFileURL(path.resolve(rootDir, specifier)).href
    : specifier;
  const module = await import(target);
  return module.default || module.Reporter || module;
}

function normalizeDescriptor(descriptor) {
  if (typeof descriptor === 'string') return { name: descriptor, options: Object.create(null) };
  return {
    name: String(descriptor?.name || descriptor?.reporter || ''),
    options: descriptor?.options && typeof descriptor.options === 'object' ? descriptor.options : Object.create(null),
  };
}

function applyFailures(summary, failures) {
  if (!summary || !failures.length) return;
  summary.reporters ||= { failed: 0 };
  const existing = Number(summary.reporters.failed) || 0;
  summary.reporters.failed = Math.max(existing, failures.length);
  summary.failures ||= [];
  const known = new Set(summary.failures.map((failure) => failure?.code === 'RNT_REPORTER_FAILURE' ? `${failure.reporter}:${failure.message}` : null));
  for (const failure of failures) {
    const serialized = serializeError(failure.error);
    const key = `${failure.reporter}:${serialized.message}`;
    if (known.has(key)) continue;
    known.add(key);
    summary.failures.push({ ...serialized, code: 'RNT_REPORTER_FAILURE', reporter: failure.reporter });
  }
  summary.success = false;
  if (!summary.interrupted) summary.exitCode = 1;
}

export class ReporterBus {
  constructor(reporters, styler) {
    this.reporters = reporters;
    this.styler = styler;
    this.unsubscribe = null;
    this.errors = [];
  }

  static async create(configuration) {
    const styler = await createTerminalStyler(configuration);
    const redact = createRedactor(configuration.security?.redact);
    const reporters = [];
    for (const rawDescriptor of configuration.reporters) {
      const descriptor = normalizeDescriptor(rawDescriptor);
      if (descriptor.name === 'silent') continue;
      const sharedOptions = configuration.reporterOptions?.[descriptor.name] || Object.create(null);
      const options = {
        ...sharedOptions,
        ...descriptor.options,
        outputDir: descriptor.options.outputDir || sharedOptions.outputDir || configuration.outputDir,
        styler,
        redact,
      };
      const Reporter = BUILTINS[descriptor.name] || await loadCustom(descriptor.name, configuration.rootDir);
      const instance = typeof Reporter === 'function' ? new Reporter(options) : Reporter;
      if (!instance || typeof instance !== 'object') {
        throw new TypeError(`Reporter '${descriptor.name}' did not resolve to a reporter instance.`);
      }
      reporters.push({ name: descriptor.name, instance });
    }
    return new ReporterBus(reporters, styler);
  }

  attach(eventBus) {
    this.unsubscribe = eventBus.on('*', async (event) => {
      const terminal = event.type === 'run:complete' || event.type === 'run:interrupted';
      if (terminal) applyFailures(event.payload, this.errors);
      for (const record of this.reporters) {
        try {
          await record.instance.handle?.(event);
        } catch (error) {
          this.errors.push({ reporter: record.name, error });
          if (terminal) applyFailures(event.payload, this.errors);
        }
      }
    }, { priority: -1000 });
    return this;
  }

  takeErrors() {
    const errors = this.errors.splice(0);
    return errors;
  }

  async dispose() {
    this.unsubscribe?.();
    this.unsubscribe = null;
    const errors = [];
    for (const record of this.reporters) {
      try { await record.instance.dispose?.(); } catch (error) { errors.push(error); }
    }
    try { await this.styler.dispose?.(); } catch (error) { errors.push(error); }
    if (errors.length) throw new AggregateError(errors, 'Reporter disposal failed.');
  }
}
