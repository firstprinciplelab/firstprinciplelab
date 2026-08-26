'use strict';
import crypto from "crypto";


// src/submodules/config/flags.js// moved import for crypto

function stableHash(input) {
  const h = crypto.createHash('sha256');
  h.update(String(input || ''), 'utf8');
  const hex = h.digest('hex');
  // Convert first 8 hex chars to int
  return parseInt(hex.slice(0, 8), 16) >>> 0;
}

function percentBucket(subjectId) {
  const n = stableHash(subjectId);
  return n % 100; // 0..99
}

function evaluateFlag(def, ctx) {
  if (typeof def === 'boolean') { return def; }
  if (def === null || typeof def !== 'object') { return false; }
  const subject = (ctx && (ctx.userId || ctx.id || ctx.subjectId || ctx.sessionId)) || '';
  if (def.rollout !== undefined) {
    const pct = Math.max(0, Math.min(100, Number(def.rollout) || 0));
    return percentBucket(subject) < pct;
  }
  if (Array.isArray(def.rules)) {
    for (let i = 0; i < def.rules.length; i += 1) {
      const r = def.rules[i];
      if (r && typeof r.match === 'object') {
        let ok = true;
        const keys = Object.keys(r.match);
        for (let j = 0; j < keys.length; j += 1) {
          const k = keys[j];
          if ((ctx && ctx[k]) !== r.match[k]) { ok = false; break; }
        }
        if (ok === true) {
          if (r.rollout !== undefined) {
            const pct = Math.max(0, Math.min(100, Number(r.rollout) || 0));
            if (percentBucket(subject) < pct) { return true; }
          } else if (typeof r.value === 'boolean') {
            return r.value;
          }
        }
      }
    }
  }
  return false;
}

function pickVariant(def, ctx) {
  if (!def || typeof def !== 'object' || !Array.isArray(def.variants)) { return undefined; }
  const subject = (ctx && (ctx.userId || ctx.id || ctx.subjectId || ctx.sessionId)) || '';
  const bucket = (stableHash(subject) % 10000) / 100; // 0..99.99
  let acc = 0;
  for (let i = 0; i < def.variants.length; i += 1) {
    const v = def.variants[i];
    const weight = Math.max(0, Math.min(100, Number(v.weight) || 0));
    acc += weight;
    if (bucket < acc) { return v.value !== undefined ? v.value : v.name; }
  }
  return def.variants.length > 0 ? (def.variants[0].value !== undefined ? def.variants[0].value : def.variants[0].name) : undefined;
}

export default { evaluateFlag, pickVariant, stableHash };
export  { evaluateFlag, pickVariant, stableHash };


