import { createHash } from 'node:crypto';

export function keyFromLabel(label) {
  return createHash('sha256').update(`rnfs-cookbook:${label}`).digest();
}

export function createKeyRing({ primary = 'k2', keys = ['k1', 'k2'] } = {}) {
  const ring = new Map(keys.map((id) => [id, keyFromLabel(id)]));
  return {
    primary,
    revoke(id) { ring.delete(String(id)); },
    resolver(context = {}) {
      const requested = context.keyId || context.encryption?.keyId || context.key?.keyId || null;
      const id = context.purpose === 'encrypt' ? primary : (requested || primary);
      const key = ring.get(String(id));
      return key ? { key, keyId: String(id) } : null;
    },
    describe() { return { primary, keyIds: [...ring.keys()] }; },
  };
}
