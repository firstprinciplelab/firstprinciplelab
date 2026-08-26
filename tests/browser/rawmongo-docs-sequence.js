'use strict';

function assert(condition, message, details = null) {
  if (!condition) {
    const error = new Error(message);
    error.details = details;
    throw error;
  }
}

function countAssets(fragment, selector) {
  return [...document.querySelectorAll(selector)].filter((node) =>
    String(node.href || node.src || '').includes(fragment)).length;
}

function assertDocsReady(path, { table = false, code = false } = {}) {
  assert(location.pathname === path, `Expected ${path}, received ${location.pathname}.`);
  assert(window.__rawnodeDocs?.version >= 10, 'Docs runtime v10+ is active.');
  assert(document.querySelector('[data-docs-article]'), 'Docs article exists.');
  assert(document.querySelectorAll('.docs-heading-anchor').length > 0,
    'Heading anchors are initialized.');
  if (table) {
    assert(document.querySelectorAll('.docs-table-wrap table.docs-table').length > 0,
      'Markdown tables are enhanced.');
    assert(document.querySelectorAll('[data-docs-markdown-content] table:not(.docs-table)').length === 0,
      'No raw Markdown tables remain.');
  }
  if (code) {
    assert(document.querySelectorAll('.docs-code-block, docs-code[data-docs-enhanced="1"]').length > 0,
      'Code blocks are enhanced.');
  }
}

export async function runRawMongoDocsSdspaSequence() {
  const runtime = window.RawNode?.sdspa;
  assert(runtime?.__runtime, 'SDSPA runtime is available.');

  runtime.configure({
    fallbackReload: false,
    trace: { enabled: true, console: false, historyLimit: 100 },
    assets: { waitForStyles: true, failFast: true },
    lifecycle: { modulesRequired: true },
  });

  const sequence = [
    ['/docs/1.x/rawmongo', {}],
    ['/docs/1.x/rawmongo/admin', {}],
    ['/docs/1.x/rawmongo/admin/command', { table: true, code: true }],
    ['/docs/1.x/rawmongo/admin/configuration', { table: true, code: true }],
  ];

  for (const [path, expectations] of sequence) {
    await runtime.navigate(path, { source: 'rawmongo-acceptance' });
    assertDocsReady(path, expectations);
  }

  const beforeBack = location.pathname;
  history.back();
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Back navigation timed out.')), 10000);
    const onReady = () => {
      clearTimeout(timer);
      document.removeEventListener('rawnode:sdspa:page:ready', onReady);
      resolve();
    };
    document.addEventListener('rawnode:sdspa:page:ready', onReady);
  });
  assert(location.pathname !== beforeBack, 'Browser Back completed through SDSPA.');
  assertDocsReady('/docs/1.x/rawmongo/admin/command', { table: true, code: true });

  history.forward();
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Forward navigation timed out.')), 10000);
    const onReady = () => {
      clearTimeout(timer);
      document.removeEventListener('rawnode:sdspa:page:ready', onReady);
      resolve();
    };
    document.addEventListener('rawnode:sdspa:page:ready', onReady);
  });
  assertDocsReady('/docs/1.x/rawmongo/admin/configuration', { table: true, code: true });

  assert(countAssets('rawnode-docs.css', 'link[rel="stylesheet"]') === 1,
    'Docs foundation stylesheet is not duplicated.');
  assert(countAssets('rawnode-docs.js', 'script[src]') === 1,
    'Docs runtime is not duplicated.');

  const traces = runtime.diagnostics().traces;
  assert(traces.filter((trace) => trace.status === 'success').length >= sequence.length,
    'Successful navigation traces are available.');

  return {
    ok: true,
    current: location.pathname,
    traces,
  };
}

window.runRawMongoDocsSdspaSequence = runRawMongoDocsSdspaSequence;
