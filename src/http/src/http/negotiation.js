'use strict';

/** Parse RFC-style comma separated weighted tokens (Accept-Encoding/Language). */
export function parseWeightedTokens(header) {
  if (typeof header !== 'string' || !header.trim()) return [];
  const out = [];
  let order = 0;
  for (const raw of header.split(',')) {
    const parts = raw.split(';');
    const token = parts.shift()?.trim().toLowerCase();
    if (!token) continue;
    let q = 1;
    for (const param of parts) {
      const index = param.indexOf('=');
      if (index === -1) continue;
      if (param.slice(0, index).trim().toLowerCase() !== 'q') continue;
      const value = Number(param.slice(index + 1).trim());
      q = Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : 0;
    }
    out.push({ token, q, order: order++ });
  }
  out.sort((a, b) => b.q - a.q || specificity(b.token) - specificity(a.token) || a.order - b.order);
  return out;
}

export function negotiateToken(header, offered, { defaultToken = null, aliases = null } = {}) {
  const values = parseWeightedTokens(header);
  const candidates = (Array.isArray(offered) ? offered : [offered]).map((value) => String(value).toLowerCase());
  if (values.length === 0) return defaultToken ?? candidates[0] ?? null;

  let best = null;
  for (let ci = 0; ci < candidates.length; ci++) {
    const candidate = candidates[ci];
    let match = null;
    for (const item of values) {
      const token = aliases?.[item.token] || item.token;
      if (token === candidate || token === '*') {
        match = item;
        break;
      }
    }
    if (!match || match.q <= 0) continue;
    if (!best || match.q > best.q || (match.q === best.q && match.order < best.order)) {
      best = { token: candidate, q: match.q, order: match.order, offeredOrder: ci };
    }
  }
  return best?.token || null;
}

export function tokenQuality(header, target) {
  const wanted = String(target).toLowerCase();
  const values = parseWeightedTokens(header);
  let wildcard = null;
  for (const item of values) {
    if (item.token === wanted) return item.q;
    if (item.token === '*') wildcard = item.q;
  }
  return wildcard ?? (wanted === 'identity' ? 1 : 0);
}

function specificity(token) {
  return token === '*' ? 0 : token.includes('-') ? 2 : 1;
}
