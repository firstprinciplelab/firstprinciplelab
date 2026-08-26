import { MongoClient } from '#rawmongo';

export async function runChangeStreamBridge(options = {}) {
  const uri = options.uri || process.env.RAWMONGO_REPLICA_SET_URI || process.env.RAWMONGO_SHARDED_URI;
  if (!uri) return { skipped: true, reason: 'Replica-set or sharded URI is required for change streams.' };
  const client = new MongoClient(uri, { profile: options.profile || 'production', retryReads: true, retryWrites: true });
  await client.connect();
  const stream = client.db(options.database || 'rawmongo_operations').collection(options.collection || 'operations_events').watch([], {
    fullDocument: 'updateLookup',
    maxResumeAttempts: options.maxResumeAttempts || 3,
    checkpoint: options.checkpoint,
  });
  try {
    const event = await stream.tryNext();
    if (event && typeof options.dispatch === 'function') await options.dispatch('operations.change', event);
    return { skipped: false, event };
  } finally { await stream.close(); await client.close({ force: true }); }
}

export default runChangeStreamBridge;
