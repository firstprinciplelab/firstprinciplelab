'use strict';
const node = document.getElementById('rn-chat-showcase-config');
let value = {};
try { value = JSON.parse(node?.textContent || '{}') || {}; } catch {}
show('protocol', value.protocol || null);
show('topology', value.topology || null);
show('delivery', value.metrics ? { health: value.health, metrics: value.metrics } : null);
show('slo', value.slo || null);
async function refresh() {
  try {
    const response = await fetch('/chat/showcase/data', { headers: { accept: 'application/json' }, credentials: 'same-origin' });
    const data = await response.json();
    const next = data.showcase || {};
    show('protocol', next.protocol || null);
    show('topology', next.topology || null);
    show('delivery', next.metrics ? { health: next.health, metrics: next.metrics } : null);
    show('slo', next.slo || null);
  } catch {}
}
function show(name, data) { const target = document.querySelector(`[data-showcase="${name}"]`); if (target) target.textContent = JSON.stringify(data, null, 2); }
const timer = setInterval(refresh, 5_000); timer.unref?.();
window.addEventListener('pagehide', () => clearInterval(timer), { once:true });
