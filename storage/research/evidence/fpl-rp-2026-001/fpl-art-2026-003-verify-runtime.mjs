#!/usr/bin/env node
'use strict';

import path from 'node:path';
import { pathToFileURL } from 'node:url';

const root = path.resolve(process.argv[2] || process.cwd());
globalThis.location = new URL('http://localhost:3000/research');

const parserUrl = pathToFileURL(
  path.join(root, 'public/assets/js/sdspa/protocol/ResponseParser.js'),
);
const domUrl = pathToFileURL(
  path.join(root, 'public/assets/js/sdspa/support/dom.js'),
);

const [{ ResponseParser }, { shouldInterceptAnchor }] = await Promise.all([
  import(parserUrl.href),
  import(domUrl.href),
]);

const envelope = {
  protocol: 3,
  protocolVersion: 3,
  page: {
    protocol: 3,
    protocolVersion: 3,
    version: 3,
    navigationId: 'navigation-verification',
    url: '/research',
    status: 200,
    target: '#app',
    layoutTarget: '#rn-site',
    layout: {
      key: 'fpl.public',
      target: '#rn-site',
      pageTarget: '#app',
      outlet: '#app',
    },
    id: 'research.index',
    title: 'Research — First Principle Lab',
    html: '<section id="research-method"><h1>Research</h1></section>',
    componentOnly: false,
    morph: true,
    preserveScroll: true,
    assets: [],
    modules: [],
    regions: [],
    security: { sameOrigin: true },
  },
};

const response = new Response(JSON.stringify(envelope), {
  status: 200,
  headers: {
    'content-type': 'application/vnd.rawnode.sdspa+json; charset=utf-8',
    'x-rawnode-sdspa-navigation': 'navigation-verification',
  },
});

const page = await new ResponseParser().response(response, {
  navigationId: 'navigation-verification',
});

assert(page.id === 'research.index', 'Protocol-v3 page identity was not parsed.');
assert(
  page.html.includes('id="research-method"'),
  'Protocol-v3 page HTML was not materialized.',
);
assert(page.layout.key === 'fpl.public', 'Layout identity was not preserved.');
assert(page.layout.pageTarget === '#app', 'Page target was not preserved.');

const hashAnchor = anchor('#research-method');
assert(
  shouldInterceptAnchor(hashAnchor, click()) === false,
  'Same-document fragment links must not be intercepted by SDSPA.',
);

const routeAnchor = anchor('/technologies');
assert(
  shouldInterceptAnchor(routeAnchor, click()) === true,
  'Same-origin route links should remain interceptable.',
);

process.stdout.write(
  'Protocol-v3 JSON parsing and fragment-link ownership: OK\n',
);

function anchor(href) {
  return {
    nodeName: 'A',
    target: '',
    dataset: Object.create(null),
    href: new URL(href, globalThis.location.href).href,
    hasAttribute(name) {
      return name === 'href';
    },
    getAttribute(name) {
      if (name === 'href') return href;
      if (name === 'rel') return null;
      return null;
    },
  };
}

function click() {
  return {
    button: 0,
    metaKey: false,
    ctrlKey: false,
    shiftKey: false,
    altKey: false,
  };
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}
