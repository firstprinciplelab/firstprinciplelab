'use strict';

const {
  runDoctor,
  runCompatibilityCheck,
  runBenchmark,
  inspectFile,
} = require('./commands.js');

function parseArgs(argv) {
  const positional = [];
  const options = {};
  for (let index = 0; index < argv.length; index++) {
    const argument = argv[index];
    if (!argument.startsWith('--')) {
      positional.push(argument);
      continue;
    }
    const equals = argument.indexOf('=');
    if (equals >= 0) {
      options[argument.slice(2, equals)] = argument.slice(equals + 1);
      continue;
    }
    const key = argument.slice(2);
    const next = argv[index + 1];
    if (next != null && !next.startsWith('--')) {
      options[key] = next;
      index++;
    } else options[key] = true;
  }
  return { positional, options };
}

function print(value, options = {}) {
  if (options.json || typeof value !== 'string') {
    process.stdout.write(`${JSON.stringify(value, null, 2)}\n`);
  } else process.stdout.write(`${value}\n`);
}

async function runCli(argv = process.argv.slice(2)) {
  const api = require('../../../index.cjs');
  const { positional, options } = parseArgs(argv);
  const command = positional.shift() || 'help';
  const runtime = options.profile
    ? api.createBSON({ profile: options.profile })
    : api.defaultRuntime;
  let ownsRuntime = runtime !== api.defaultRuntime;

  try {
    let result;
    if (command === 'doctor') result = await runDoctor(runtime, { depth: options.depth });
    else if (command === 'compat') result = runCompatibilityCheck(api);
    else if (command === 'bench') result = runBenchmark(runtime, { iterations: options.iterations });
    else if (command === 'inspect') {
      if (!positional[0]) throw new Error('Usage: rawnode-bson inspect <file> [--json]');
      result = await inspectFile(runtime, positional[0], { maxDocuments: options['max-documents'] });
    } else if (command === 'profiles') {
      result = Object.fromEntries(Object.entries(api.BSON_PROFILES).map(([name, profile]) => [name, profile]));
    } else if (command === 'help' || command === '--help' || command === '-h') {
      print([
        'RawNode BSON CLI',
        '',
        '  rawnode-bson doctor [--profile=compat] [--depth=4000] [--json]',
        '  rawnode-bson compat [--json]',
        '  rawnode-bson bench [--iterations=100000] [--json]',
        '  rawnode-bson inspect <file> [--max-documents=10000] [--json]',
        '  rawnode-bson profiles [--json]',
      ].join('\n'), { json: false });
      return 0;
    } else throw new Error(`Unknown BSON command: ${command}`);

    print(result, options);
    return result?.ok === false ? 1 : 0;
  } finally {
    if (ownsRuntime) await runtime.close();
  }
}

module.exports = { parseArgs, runCli };
