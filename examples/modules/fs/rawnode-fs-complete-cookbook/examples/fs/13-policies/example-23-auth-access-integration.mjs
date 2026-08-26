import assert from 'node:assert/strict';
import { createRNFS } from '#fs';
import { runMain } from '#cookbook/main.mjs';

const ABILITIES = Object.freeze([
  'fs.read','fs.write','fs.append','fs.delete','fs.list','fs.copy','fs.move','fs.presign',
  'fs.metadata.read','fs.metadata.write','fs.acl.manage','fs.multipart','fs.verify',
]);

class ApplicationAccessGate {
  constructor(grants = {}) { this.grants = grants; }
  allows(user, ability) { return Boolean(user && (this.grants[user.role] || []).includes(ability)); }
}

function actionForAbility(ability) {
  return ({ 'fs.read':'read','fs.write':'write','fs.append':'write','fs.delete':'delete','fs.list':'read','fs.copy':'write','fs.move':'write','fs.presign':'read','fs.metadata.read':'metadata.read','fs.metadata.write':'write','fs.acl.manage':'write','fs.multipart':'write','fs.verify':'read' })[ability];
}

async function guarded(gate, user, ability, operation) {
  if (!ABILITIES.includes(ability)) throw new Error(`Unknown application storage ability: ${ability}`);
  if (!gate.allows(user, ability)) throw Object.assign(new Error('Application Access denied storage ability.'), { code: 'ACCESS_DENIED', status: 403 });
  return operation({ authContext: { userId: user.id, roles: [user.role], tenantId: user.tenantId }, tenantId: user.tenantId, action: actionForAbility(ability) });
}

export async function run() {
  const gate = new ApplicationAccessGate({ editor: ['fs.read','fs.write','fs.list','fs.metadata.read','fs.metadata.write','fs.verify'], viewer: ['fs.read','fs.list'] });
  const fs = createRNFS({ audit: { enabled: false }, policies: { defaultEffect: 'allow' }, mounts: { private: { driver: 'memory', scheme: 'memory' } } });
  const editor = { id: 'u1', role: 'editor', tenantId: 't1' };
  const viewer = { id: 'u2', role: 'viewer', tenantId: 't1' };
  try {
    await guarded(gate, editor, 'fs.write', (context) => fs.write('memory://private/document.txt', 'server-side authorized', {}, context));
    const text = await guarded(gate, viewer, 'fs.read', (context) => fs.getText('memory://private/document.txt', { maxBytes: 64 }, context));
    assert.equal(text, 'server-side authorized');
    await assert.rejects(guarded(gate, viewer, 'fs.delete', (context) => fs.remove('memory://private/document.txt', {}, context)), (error) => error.code === 'ACCESS_DENIED');
    return { ok: true, abilities: ABILITIES, integrationContract: 'RawNode Auth supplies the user; RawNode Access checks application ability names; RNFS receives authContext server-side.' };
  } finally { await fs.close(); }
}

await runMain(import.meta.url, run);
