'use strict';

import { Command } from '../Command.js';
import { parseFlags, resolveAppRoot } from '../utils/GeneratorUtils.js';
import { scaffoldReactiveComponent } from '../generation/ReactiveComponentScaffolder.js';

export class MakeReactiveCommand extends Command {
  constructor(app) {
    super(app);
    this.signature = 'make:reactive {name}';
    this.description = 'Create a pure client ReactiveComponent or a paired server/client Live component.';
  }

  async handle() {
   
    const flags = parseFlags(this.input()?.raw ?? process.argv.slice(3));
    const name = this.argument('name');

    if (!name || flags.help || flags.h) {
      this.line?.([
        'Usage:',
        '  node raw make:reactive {name} [options]',
        '',
        'Options:',
        '  --template=blank|counter|list|form|chat',
        '  --paired                         Generate server Live + client companion',
        '  --props=count,title              Declare props with null defaults',
        '  --props={"count":5,"title":"Counter"}',
        '  --actions=increment,decrement    Add explicit scaffolded actions',
        '  --auto-register                  Patch the client component registry entry',
        '  --route                          Add a server fallback route',
        '  --path=/counter                  Route path used with --route',
        '  --dry-run                        Print the deterministic write plan only',
        '  --force                          Explicitly replace generated target files',
        '',
        'Server-only components remain owned by: node raw make:live {name}',
      ].join('\n'));
      return;
    }

    if (flags.server === true) {
      throw new Error('Use "node raw make:live {name}" for a server-only LiveComponent. Use --paired for a server/client pair.');
    }

    const result = await scaffoldReactiveComponent({
      root: resolveAppRoot(this.app),
      name,
      template: flags.template || 'blank',
      paired: Boolean(flags.paired),
      autoRegister: Boolean(flags['auto-register'] || flags.autoRegister),
      route: Boolean(flags.route),
      path: flags.path || null,
      props: parseProps(flags.props),
      actions: parseCsv(flags.actions),
      force: Boolean(flags.force || flags.f),
      dryRun: Boolean(flags['dry-run'] || flags.dry),
    });

    for (const file of result.files) {
      const label = result.dryRun ? 'would write' : file.action;
      this.info?.(`${label}: ${file.path}`);
    }

    this.success?.(
      `Reactive component scaffold ${result.dryRun ? 'planned' : 'created'} (${result.mode}, ${result.template}).`,
    );
    return result;
  }
}

function parseProps(value) {
  if (value == null || value === '') return undefined;
  const source = String(value).trim();
  if (!source) return undefined;
  if (source.startsWith('{')) {
    try {
      const parsed = JSON.parse(source);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        throw new TypeError('expected an object');
      }
      return parsed;
    } catch (error) {
      throw new Error(`--props contains invalid JSON: ${error?.message || error}`);
    }
  }
  return parseCsv(source);
}

function parseCsv(value) {
  if (value == null || value === '') return undefined;
  return Array.from(new Set(
    String(value)
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean),
  ));
}

export default MakeReactiveCommand;
