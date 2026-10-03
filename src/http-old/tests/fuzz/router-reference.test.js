'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import rawnodeHttp from '../../src/index.js';
import { startApp } from '../helpers/http.js';

function random(seed = 0x51f15e) {
  let state = seed >>> 0;
  return () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return (state >>> 0) / 0x1_0000_0000;
  };
}

function matchPattern(pattern, pathname) {
  const p = pattern.split('/').filter(Boolean);
  const v = pathname.split('/').filter(Boolean);
  let pi = 0;
  let vi = 0;
  while (pi < p.length) {
    const segment = p[pi];
    if (segment === '*') return true;
    if (vi >= v.length) return false;
    if (!segment.startsWith(':') && segment !== v[vi]) return false;
    pi++;
    vi++;
  }
  return vi === v.length;
}

test('compiled dual-trie routing agrees with a simple registration-order reference matcher', async () => {
  const rnd = random();
  const app = rawnodeHttp({ profile: 'safe' });
  const routes = [];
  const staticWords = ['users', 'teams', 'posts', 'files', 'settings', 'events'];

  for (let i = 0; i < 240; i++) {
    const depth = 1 + Math.floor(rnd() * 4);
    const segments = [];
    for (let j = 0; j < depth; j++) {
      const choice = rnd();
      if (j === depth - 1 && choice > 0.94) segments.push('*');
      else if (choice > 0.62) segments.push(`:p${j}`);
      else segments.push(`${staticWords[Math.floor(rnd() * staticWords.length)]}${Math.floor(rnd() * 5)}`);
    }
    const pattern = `/${segments.join('/')}`;
    const id = `r${i}`;
    routes.push({ pattern, id });
    app.get(pattern, (_req, res) => res.send(id));
  }

  const runtime = await startApp(app);
  try {
    for (let i = 0; i < 180; i++) {
      const source = routes[Math.floor(rnd() * routes.length)].pattern.split('/').filter(Boolean);
      const concrete = source.map((segment, index) => {
        if (segment === '*') return `tail${index}/more${i % 3}`;
        if (segment.startsWith(':')) return `value${i}-${index}`;
        return segment;
      });
      if (rnd() > 0.82) concrete.push(`extra${i}`);
      const pathname = `/${concrete.join('/')}`;
      const expected = routes.find((route) => matchPattern(route.pattern, pathname));
      const response = await runtime.request({ path: pathname });
      assert.equal(response.status, expected ? 200 : 404, pathname);
      if (expected) assert.equal(response.body, expected.id, `${pathname} should match ${expected.pattern}`);
    }
  } finally { await runtime.close(); }
});
