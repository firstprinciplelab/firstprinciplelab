'use strict';

export async function formatSessionPrometheus(manager, options = {}) {
  const prefix = String(options.prefix || manager?.config?.observability?.prefix || 'rawnode_session').replace(/[^a-zA-Z0-9_:]/g, '_');
  const health = await manager.health();
  const queue = health.commitQueue || {};
  const lines = [manager.prometheus(prefix).trim()];
  lines.push(`${prefix}_ready ${health.ready === false ? 0 : 1}`);
  lines.push(`${prefix}_live ${health.live === false ? 0 : 1}`);
  lines.push(`${prefix}_stateful ${health.stateful ? 1 : 0}`);
  lines.push(`${prefix}_commit_in_flight ${Number(queue.inFlight) || 0}`);
  lines.push(`${prefix}_commit_queued ${Number(queue.queued) || 0}`);
  lines.push(`${prefix}_commit_queued_bytes ${Number(queue.queuedBytes) || 0}`);
  return `${lines.filter(Boolean).join('\n')}\n`;
}

export default formatSessionPrometheus;
