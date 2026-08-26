'use strict';

// src/submodules/services/pub-sub-service/router/index.js
// Lightweight segment matcher for '*' and '**' (no heavy regex on hot path)

function splitTopic(topic) {
  return topic.split('.');
}

function isValidTopic(topic) {
  if (typeof topic !== 'string') return false;
  if (topic.length === 0) return false;
  // allow [A-Za-z0-9._:/-]
  for (let i = 0; i < topic.length; i += 1) {
    const ch = topic.charCodeAt(i);
    const c = topic[i];
    if (ch < 32) return false; // no control chars
    const ok =
      (ch >= 48 && ch <= 57) || // 0-9
      (ch >= 65 && ch <= 90) || // A-Z
      (ch >= 97 && ch <= 122) || // a-z
      c === '.' || c === '_' || c === ':' || c === '/' || c === '-';
    if (ok === false) return false;
  }
  return true;
}

function compilePattern(pattern) {
  const tokens = pattern.split('.');
  const hasGlob = tokens.indexOf('*') !== -1 || tokens.indexOf('**') !== -1;

  function matchSegments(segments, iTok, iSeg, params) {
    if (iTok === tokens.length && iSeg === segments.length) {
      return true;
    }
    if (iTok === tokens.length) {
      return false;
    }
    const t = tokens[iTok];

    if (t === '**') {
      // '**' matches any number of segments (including zero)
      if (iTok === tokens.length - 1) {
        // terminal '**' consumes the rest
        params.push(segments.slice(iSeg).join('.'));
        return true;
      }
      // try to align the next token across remaining segments
      for (let skip = iSeg; skip <= segments.length; skip += 1) {
        const ok = matchSegments(segments, iTok + 1, skip, params);
        if (ok === true) {
          return true;
        }
      }
      return false;
    }

    if (iSeg >= segments.length) {
      return false;
    }

    if (t === '*') {
      params.push(segments[iSeg]);
      return matchSegments(segments, iTok + 1, iSeg + 1, params);
    }

    if (t === segments[iSeg]) {
      return matchSegments(segments, iTok + 1, iSeg + 1, params);
    }

    return false;
  }

  function matcher(topic) {
    const segs = splitTopic(topic);
    const params = [];
    const ok = matchSegments(segs, 0, 0, params);
    return ok ? { ok: true, params: params } : { ok: false, params: [] };
  }

  return {
    pattern: pattern,
    hasGlob: hasGlob,
    match: matcher
  };
}

function Router() {
  this._subs = new Map(); // subId -> sub
  this._compiled = new Map(); // pattern -> compiled
  this._byTopicHint = new Map(); // topic -> cached matches (fast path)
}

Router.prototype.compile = function compile(pattern) {
  if (this._compiled.has(pattern) === true) {
    return this._compiled.get(pattern);
  }
  const c = compilePattern(pattern);
  this._compiled.set(pattern, c);
  return c;
};

Router.prototype.add = function add(sub) {
  this._subs.set(sub.id, sub);
  // naive: clear topic hint cache when patterns change
  this._byTopicHint.clear();
};

Router.prototype.remove = function remove(subId) {
  this._subs.delete(subId);
  this._byTopicHint.clear();
};

Router.prototype.find = function find(topic) {
  if (this._byTopicHint.has(topic) === true) {
    return this._byTopicHint.get(topic);
  }
  const matches = [];
  this._subs.forEach((sub) => {
    const m = sub.matcher.match(topic);
    if (m.ok === true) {
      matches.push({ sub: sub, params: m.params });
    }
  });
  this._byTopicHint.set(topic, matches);
  return matches;
};

Router.prototype.isValidTopic = isValidTopic;

export default Router;
export { Router };


