'use strict';

import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { MongoClient, MemoryMongoClient } from '#rawmongo';

export { assert };

export function print(label, value) {
  process.stdout.write(`${JSON.stringify({ example: label, value }, null, 2)}\n`);
  return value;
}

export function isMain(metaUrl) {
  return Boolean(process.argv[1]) && pathToFileURL(process.argv[1]).href === metaUrl;
}

export async function withMemory(callback, options = {}) {
  const client = new MemoryMongoClient({ defaultDb: options.database || 'rawmongo_cookbook' });
  await client.connect();
  try {
    return await callback(client, client.db(options.database || 'rawmongo_cookbook'));
  } finally {
    await client.close();
  }
}

export async function withLiveClient(callback, options = {}) {
  const uri = options.uri || process.env.RAWMONGO_INTEGRATION_URI || process.env.MONGO_URI;
  if (!uri) {
    return print(options.label || 'live-rawmongo', {
      skipped: true,
      reason: 'Set RAWMONGO_INTEGRATION_URI or MONGO_URI to run this topology-gated example.',
      topology: options.topology || 'standalone-or-better',
    });
  }

  const client = new MongoClient(uri, {
    profile: options.profile || process.env.RAWMONGO_PROFILE || 'enterprise',
    retryReads: options.retryReads,
    retryWrites: options.retryWrites,
    ...options.clientOptions,
  });

  await client.connect();
  try {
    const capabilities = client.capabilities();
    if (options.capability && capabilities?.[options.capability] !== true) {
      return print(options.label || 'live-rawmongo', {
        skipped: true,
        reason: `Connected topology does not advertise ${options.capability}.`,
        capabilities,
      });
    }
    return await callback(client, client.db(options.database || process.env.RAWMONGO_DATABASE || 'rawmongo_cookbook'));
  } finally {
    await client.close({ force: true });
  }
}

export async function collectReadable(readable) {
  const chunks = [];
  for await (const chunk of readable) chunks.push(chunk);
  return chunks;
}
