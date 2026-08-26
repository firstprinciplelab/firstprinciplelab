#!/usr/bin/env node
'use strict';

import { readFile } from 'node:fs/promises';
import defaultConfig from '../config/code-highlighter.js';
import { CodeHighlighterManager } from '../src/code-highlighter/CodeHighlighterManager.js';

const { command, args, options } = parse(process.argv.slice(2));
const manager = new CodeHighlighterManager({ config: { ...defaultConfig, profile: options.profile || defaultConfig.profile } });

try {
  let result;
  switch (command || 'help') {
    case 'help': result = usage(); break;
    case 'doctor': result = await manager.doctor(); break;
    case 'languages': result = manager.languages(); break;
    case 'themes': result = manager.themes(); break;
    case 'snapshot': result = manager.snapshot(); break;
    case 'bench': result = manager.benchmark({ iterations: Number(options.iterations) || 1_000, language: options.language || 'js' }); break;
    case 'grammar:validate': result = manager.studio.validateGrammar(args[0] || options.language || 'rawpress'); break;
    case 'theme:validate': result = manager.validateTheme(JSON.parse(await readFile(required(args[0], 'theme file'), 'utf8')), { strict: bool(options.strict) }); break;
    case 'theme:contrast': result = manager.auditTheme(args[0] || options.theme || 'rawnode-auto'); break;
    case 'theme:import': { const file = required(args[0], 'theme file'); const input = JSON.parse(await readFile(file, 'utf8')); result = manager.importTheme(args[1] || options.name || input.name || 'imported-theme', input, { strict: bool(options.strict), register: bool(options.register) }); break; }
    case 'inspect': {
      const file = required(args[0], 'source file'); const source = await readFile(file, 'utf8'); const language = options.language || manager.detect(source, { filename: file }).language; result = manager.studio.inspect(source, language); break;
    }
    case 'highlight': {
      const file = required(args[0], 'source file'); const source = await readFile(file, 'utf8'); const language = options.language || manager.detect(source, { filename: file }).language;
      const format = String(options.format || (options.ssr ? 'ssr' : 'html')).toLowerCase();
      result = format === 'ssr'
        ? manager.renderCodeBlock(source, { language, file, lineNumbers: bool(options['line-numbers']) })
        : manager.render(source, language, format, { positions: bool(options.positions) });
      break;
    }
    default: throw Object.assign(new Error(`Unknown command '${command}'.`), { code: 'HIGHLIGHTER_COMMAND_UNKNOWN' });
  }
  if (typeof result === 'string') process.stdout.write(`${result}\n`); else process.stdout.write(`${JSON.stringify(result, null, options.compact ? 0 : 2)}\n`);
} catch (error) {
  process.stderr.write(`${JSON.stringify({ ok: false, error: { name: error.name, code: error.code || null, message: error.message, details: error.details || null } }, null, 2)}\n`);
  process.exitCode = 1;
} finally { manager.close(); }

function parse(argv) { const args = []; const options = Object.create(null); let command = null; for (let index = 0; index < argv.length; index++) { const value = argv[index]; if (!value.startsWith('--')) { if (!command) command = value; else args.push(value); continue; } const equal = value.indexOf('='); if (equal !== -1) { options[value.slice(2, equal)] = value.slice(equal + 1); continue; } const name = value.slice(2); const next = argv[index + 1]; if (next != null && !next.startsWith('--')) { options[name] = next; index++; } else options[name] = true; } return { command, args, options }; }
function bool(value) { return value === true || ['1', 'true', 'yes', 'on'].includes(String(value).toLowerCase()); }
function required(value, label) { if (!value) throw new TypeError(`${label} is required.`); return value; }
function usage() { return { name: 'RawNode Code Highlighter CLI', version: '4.0.0', commands: ['doctor', 'languages', 'themes', 'snapshot', 'bench', 'grammar:validate <language>', 'theme:validate <file>', 'theme:contrast [theme]', 'theme:import <file> [name]', 'inspect <file>', 'highlight <file> [--format=html|plain|tokens|semantic|ansi|ssr]'] }; }
