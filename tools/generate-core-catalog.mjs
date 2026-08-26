#!/usr/bin/env node

import { readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const packageRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const commandsRoot = path.join(packageRoot, 'overlay/src/console/commands');
const destination = path.join(packageRoot, 'overlay/src/console/catalog/CoreCommandCatalog.js');

function literal(source, property) {
  const patterns = [
    new RegExp(`this\\.${property}\\s*=\\s*(['"\`])([^\\n]*?)\\1\\s*;`),
    new RegExp(`(?:^|\\n)\\s*${property}\\s*=\\s*(['"\`])([^\\n]*?)\\1\\s*;`),
  ];
  for (const pattern of patterns) {
    const match = source.match(pattern);
    if (match && !match[2].includes('${')) return match[2];
  }
  return '';
}

function aliases(source) {
  const match = source.match(/(?:this\.)?aliases\s*=\s*\[([\s\S]*?)\]\s*;/);
  if (match) {
    const direct = Array.from(match[1].matchAll(/['"]([^'"]+)['"]/g), (item) => item[1]);
    if (direct.length) return direct;

    const reference = match[1].match(/^\s*\.\.\.([A-Za-z_$][\w$]*)\s*$/)?.[1];
    if (reference) {
      const declaration = source.match(new RegExp(
        `const\\s+${reference}\\s*=\\s*(?:Object\\.freeze\\(\\s*)?\\[([\\s\\S]*?)\\]\\s*\\)?\\s*;`,
      ));
      if (declaration) {
        return Array.from(declaration[1].matchAll(/['"]([^'"]+)['"]/g), (item) => item[1]);
      }
    }
  }
  return [];
}

function policy(name) {
  if (name === 'completion') {
    return {
      bootPolicy: 'catalog',
      risk: 'read',
      capabilities: ['console.inspect'],
    };
  }
  if (name === 'command:list') return { bootPolicy: 'catalog', risk: 'read' };
  if (name.startsWith('command:')) {
    return {
      bootPolicy: 'catalog',
      risk: 'read',
      capabilities: ['console.inspect'],
    };
  }
  if (name.startsWith('console:')) {
    if (name === 'console:manifest') {
      return {
        bootPolicy: 'catalog',
        risk: 'write',
        capabilities: ['filesystem.read', 'filesystem.write'],
        lock: 'console:manifest',
      };
    }
    return {
      bootPolicy: 'catalog',
      risk: 'read',
      capabilities: ['console.inspect'],
    };
  }
  if (name === 'serve') {
    return {
      bootPolicy: 'persistent',
      invocation: 'persistent',
      resultMode: 'persistent',
      risk: 'write',
      capabilities: ['network.listen', 'process.signals'],
      lock: 'server',
    };
  }
  if (['assets:watch', 'events:tail'].includes(name)) {
    return {
      bootPolicy: name.startsWith('events:') ? 'provider' : 'foundation',
      provider: name.startsWith('events:') ? 'EventServiceProvider' : undefined,
      requiredProviders: name.startsWith('events:') ? ['EventServiceProvider'] : undefined,
      invocation: 'persistent',
      resultMode: 'persistent',
      risk: 'read',
      capabilities: ['filesystem.watch'],
    };
  }
  if (name === 'doctor') return { bootPolicy: 'full', risk: 'read' };
  if (name.startsWith('live:')) {
    return {
      bootPolicy: 'provider',
      provider: 'LiveServiceProvider',
      requiredProviders: ['LiveServiceProvider'],
      risk: /(?:flush|action|install|publish)/.test(name) ? 'write' : 'read',
      lock: /(?:flush|action|install|publish)/.test(name) ? 'live' : null,
    };
  }
  if (name.startsWith('udp:')) {
    return {
      bootPolicy: 'provider',
      provider: 'UdpServiceProvider',
      requiredProviders: ['UdpServiceProvider'],
      risk: name.includes('secrets:generate') ? 'privileged' : 'read',
      capabilities: name.includes('secrets:generate') ? ['filesystem.write', 'secrets.write'] : ['network'],
      lock: name.includes('secrets:generate') ? 'environment' : null,
      supportsDryRun: name.includes('secrets:generate'),
    };
  }
  if (name === 'clear:cache') {
    return {
      bootPolicy: 'provider',
      provider: 'CacheServiceProvider',
      requiredProviders: ['CacheServiceProvider'],
      risk: 'write',
      lock: 'cache',
      deprecated: {
        message: 'Use "cache:clear" instead.',
        replacement: 'cache:clear',
      },
      metadata: {
        allowAliasPromotion: true,
        replacement: 'cache:clear',
      },
    };
  }
  if (name.startsWith('cache:')) {
    return {
      bootPolicy: 'provider',
      provider: 'CacheServiceProvider',
      requiredProviders: ['CacheServiceProvider'],
      risk: 'write',
      lock: 'cache',
    };
  }
  if (name.startsWith('view:')) {
    return {
      bootPolicy: 'provider',
      provider: 'ViewServiceProvider',
      requiredProviders: ['ViewServiceProvider'],
      risk: name === 'view:clear' ? 'write' : 'read',
      lock: name === 'view:clear' ? 'view-cache' : null,
    };
  }
  if (name.startsWith('env:') || name.startsWith('make:') || name.startsWith('storage:') || name.startsWith('assets:')) {
    const read = /(?:doctor|audit|status|get|verify|links)$/.test(name);
    const destructive = /(?:clean|rollback|unlink)$/.test(name);
    return {
      bootPolicy: 'foundation',
      risk: read ? 'read' : destructive ? 'destructive' : 'write',
      capabilities: read ? ['filesystem.read'] : ['filesystem.read', 'filesystem.write'],
      lock: read ? null : name.startsWith('env:') ? 'environment' : name.split(':')[0],
      supportsDryRun: !read,
    };
  }
  if (name === 'db:seed') {
    return {
      bootPolicy: 'provider',
      provider: 'FakerServiceProvider',
      requiredProviders: ['FakerServiceProvider', 'MongoServiceProvider'],
      risk: 'write',
      capabilities: ['database.write'],
      lock: 'database:seed',
      supportsDryRun: true,
    };
  }
  if (name.startsWith('events:')) {
    return {
      bootPolicy: 'provider',
      provider: 'EventServiceProvider',
      requiredProviders: ['EventServiceProvider'],
      risk: 'read',
    };
  }
  return { bootPolicy: 'foundation', risk: 'read' };
}

const files = (await readdir(commandsRoot))
  .filter((file) => /Command\.js$/.test(file) && !file.startsWith('_'))
  .sort();
const records = [];

for (const file of files) {
  const source = await readFile(path.join(commandsRoot, file), 'utf8');
  const classes = Array.from(source.matchAll(/export\s+class\s+([A-Za-z_$][\w$]*)/g), (match) => match[1])
    .filter((name) => name.endsWith('Command'));
  for (const className of classes) {
    const signature = literal(source, 'signature');
    if (!signature) continue;
    records.push({
      file,
      className,
      signature,
      description: literal(source, 'description'),
      aliases: aliases(source),
      ...policy(signature.split(/\s+/)[0].toLowerCase()),
    });
  }
}

const imports = records
  .map((record) => `import { ${record.className} } from '../commands/${record.file}';`)
  .join('\n');
const classes = records.map((record) => record.className).join(',\n  ');
const descriptors = records.map((record) => {
  const definition = { ...record };
  delete definition.file;
  delete definition.className;
  return `  new CommandDescriptor({\n    ...${JSON.stringify(definition, null, 4).replace(/\n/g, '\n    ')},\n    source: ${record.className},\n    sourceKind: 'class',\n    invocation: ${JSON.stringify(record.invocation || 'rawnode-v1')},\n    resultMode: ${JSON.stringify(record.resultMode || 'data')},\n    owner: 'rawnode.console',\n    provenance: { kind: 'core-manifest', file: ${JSON.stringify(`commands/${record.file}`)} },\n  })`;
}).join(',\n');

const output = `'use strict';\n\n// Generated by tools/generate-core-catalog.mjs. Do not edit by hand.\n${imports}\nimport { CommandDescriptor } from './CommandDescriptor.js';\n\nexport const CORE_COMMAND_CLASSES = Object.freeze([\n  ${classes}\n]);\n\nexport const CORE_COMMAND_DESCRIPTORS = Object.freeze([\n${descriptors}\n]);\n\nexport function coreCommandClasses() {\n  return [...CORE_COMMAND_CLASSES];\n}\n\nexport function coreCommandDescriptors() {\n  return [...CORE_COMMAND_DESCRIPTORS];\n}\n\nexport default CORE_COMMAND_DESCRIPTORS;\n`;

await writeFile(destination, output, 'utf8');
process.stdout.write(`Generated ${records.length} core command descriptors at ${destination}\\n`);
