'use strict';

const output = document.getElementById('results');
const checks = [];
const check = (name, condition, detail = null) => checks.push({ name, ok: Boolean(condition), detail });

await new Promise((resolve) => {
  if (globalThis.RawNode?.Live) resolve();
  else document.addEventListener('raw:connected', resolve, { once: true });
  setTimeout(resolve, 2_000);
});

check('RawNode.Live exists', !!globalThis.RawNode?.Live);
check('compatibility helpers exist', ['join', 'leave', 'private', 'navigate', 'emit', 'signal', 'broadcast'].every((name) => typeof RawNode?.[name] === 'function'));
check('delivery helpers exist', typeof RawNode?.cancelAction === 'function' && typeof RawNode?.actionStatus === 'function');
check('single-transport diagnostics exist', RawNode?.stats?.()?.transport?.adapter === 'LiveClientTransport', RawNode?.stats?.()?.transport);
check('operation journal is bounded', Number(RawNode?.stats?.()?.operations?.maxEntries || 0) > 0, RawNode?.stats?.()?.operations);

output.className = checks.every((entry) => entry.ok) ? 'pass' : 'fail';
output.textContent = JSON.stringify({ ok: checks.every((entry) => entry.ok), checks }, null, 2);
document.dispatchEvent(new CustomEvent('raw:live:harness-complete', { detail: { checks } }));
