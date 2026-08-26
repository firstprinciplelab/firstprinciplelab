'use strict';

const BASE = '/docs/1.x/__sdspa-fixtures';
const RESULTS = [];

function assert(condition, message, details = null) {
  if (!condition) {
    const error = new Error(message);
    error.details = details;
    throw error;
  }
}

function record(name, status, details = null) {
  RESULTS.push({ name, status, details });
  const method = status === 'passed' ? 'info' : 'error';
  console[method](`[SDSPA acceptance] ${status}: ${name}`, details || '');
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function waitFor(predicate, timeoutMs = 5000, label = 'condition') {
  const started = performance.now();
  return new Promise((resolve, reject) => {
    const check = () => {
      try {
        const value = predicate();
        if (value) return resolve(value);
      } catch {}
      if (performance.now() - started >= timeoutMs) {
        return reject(new Error(`Timed out waiting for ${label}.`));
      }
      requestAnimationFrame(check);
    };
    check();
  });
}

function waitForReady(path, timeoutMs = 10000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      document.removeEventListener('rawnode:sdspa:page:ready', onReady);
      reject(new Error(`Timed out waiting for page:ready: ${path}`));
    }, timeoutMs);

    const onReady = (event) => {
      const destination = String(event.detail?.destinationUrl || location.href);
      if (!new URL(destination, location.origin).pathname.endsWith(path)) return;
      clearTimeout(timer);
      document.removeEventListener('rawnode:sdspa:page:ready', onReady);
      resolve(event.detail);
    };

    document.addEventListener('rawnode:sdspa:page:ready', onReady);
  });
}

function countAsset(fragment, selector) {
  return [...document.querySelectorAll(selector)].filter((node) => {
    const value = node.href || node.src || '';
    return String(value).includes(fragment);
  }).length;
}

function assertEnhancedPage(expectedMarker = null) {
  const article = document.querySelector('[data-docs-markdown-content]');
  assert(article, 'Markdown article is present.');
  assert(
    article.querySelectorAll('.docs-table-wrap table.docs-table').length >= 1,
    'Markdown tables were enhanced.',
  );
  assert(
    article.querySelectorAll('.docs-code-block, docs-code[data-docs-enhanced="1"]').length >= 1,
    'Code blocks were enhanced.',
  );
  assert(
    article.querySelectorAll('.docs-heading-anchor').length >= 1,
    'Heading anchors were mounted.',
  );
  if (expectedMarker) {
    assert(
      document.querySelector(`[data-fixture-page="${expectedMarker}"]`),
      `Destination marker '${expectedMarker}' is present.`,
    );
  }
}

async function expectNavigationFailure(runtime, path, expectedCode = null) {
  let caught = null;
  try {
    await runtime.navigate(`${BASE}/${path}`, { source: 'acceptance-test' });
  } catch (error) {
    caught = error;
  }
  assert(caught, `Navigation '${path}' failed deterministically.`);
  if (expectedCode) {
    assert(
      caught.code === expectedCode,
      `Failure '${path}' has code ${expectedCode}.`,
      { actual: caught.code, message: caught.message },
    );
  }
  return caught;
}

async function runCase(name, fn) {
  try {
    const details = await fn();
    record(name, 'passed', details || null);
  } catch (error) {
    record(name, 'failed', {
      message: error.message,
      details: error.details || null,
      stack: error.stack,
    });
    throw error;
  }
}

export async function runRawNodeSdspaAcceptance() {
  RESULTS.length = 0;
  const runtime = window.RawNode?.sdspa;
  assert(runtime?.__runtime, 'RawNode SDSPA runtime is available.');

  runtime.configure({
    fallbackReload: false,
    trace: { enabled: true, console: false, historyLimit: 100 },
    navigation: {
      layoutMismatchStrategy: 'error',
      buildMismatchStrategy: 'error',
    },
    assets: {
      waitForStyles: true,
      waitForCriticalImages: true,
      failFast: true,
    },
    lifecycle: {
      modulesRequired: true,
      mountTimeoutMs: 5000,
      unmountTimeoutMs: 5000,
    },
  });

  await runCase('initial full-page mount', async () => {
    await waitFor(
      () => window.__rawnodeDocs?.version >= 10
        && window.RawNode?.sdspa?.diagnostics?.().mountedModules.includes('docs'),
      10000,
      'initial docs mount',
    );
    assertEnhancedPage();
    assert(
      Number(window.__rnSdspaClassicExecutions || 0) >= 1,
      'Classic fixture script executed on the initial load.',
    );
    assert(
      Number(window.__rnSdspaFixtureState?.mounts || 0) >= 1,
      'Fixture ESM page module mounted on the initial load.',
    );
    assert(
      document.querySelector('img[data-rn-critical]')?.complete === true,
      'Critical image finished loading before ready.',
    );
  });

  await runCase('RawMongo-style same-layout navigation', async () => {
    const beforeClassic = Number(window.__rnSdspaClassicExecutions || 0);
    const beforeMounts = Number(window.__rnSdspaFixtureState?.mounts || 0);
    const beforeUnmounts = Number(window.__rnSdspaFixtureState?.unmounts || 0);
    await runtime.navigate(`${BASE}/second`, { source: 'acceptance-test' });
    assertEnhancedPage('second');
    assert(
      Number(window.__rnSdspaClassicExecutions || 0) === beforeClassic + 1,
      'Page-scoped classic script executed exactly once.',
    );
    assert(
      Number(window.__rnSdspaFixtureState?.mounts || 0) === beforeMounts + 1,
      'ESM page module mounted exactly once.',
    );
    assert(
      Number(window.__rnSdspaFixtureState?.unmounts || 0) >= beforeUnmounts + 1,
      'Previous page cleanup hook ran.',
    );
  });

  await runCase('duplicate asset prevention across repeated navigation', async () => {
    for (let index = 0; index < 3; index += 1) {
      await runtime.navigate(`${BASE}/assets`, { source: 'acceptance-test' });
      await runtime.navigate(`${BASE}/second`, { source: 'acceptance-test' });
    }
    assert(countAsset('sdspa-fixture.css', 'link[rel="stylesheet"]') === 1,
      'Page stylesheet is present exactly once.');
    assert(countAsset('classic-script.js', 'script[src]') === 1,
      'Current page classic script element is present exactly once.');
    assert(countAsset('page-module.js', 'script[src]') === 1,
      'Current page ESM script element is present exactly once.');
    assertEnhancedPage('second');
  });

  await runCase('browser back and forward', async () => {
    await runtime.navigate(`${BASE}/assets`, { source: 'acceptance-test' });
    await runtime.navigate(`${BASE}/second`, { source: 'acceptance-test' });

    const backReady = waitForReady('/assets');
    history.back();
    await backReady;
    assert(new URL(location.href).pathname.endsWith('/assets'), 'Back restored assets page.');
    assertEnhancedPage();

    const forwardReady = waitForReady('/second');
    history.forward();
    await forwardReady;
    assert(new URL(location.href).pathname.endsWith('/second'), 'Forward restored second page.');
    assertEnhancedPage('second');
  });

  await runCase('rapid consecutive navigation and stale-response protection', async () => {
    const slow = runtime.navigate(`${BASE}/slow`, { source: 'acceptance-test' });
    await delay(15);
    const fast = runtime.navigate(`${BASE}/fast`, { source: 'acceptance-test' });
    await Promise.allSettled([slow, fast]);
    assert(new URL(location.href).pathname.endsWith('/fast'), 'Fast destination won the race.');
    assert(document.querySelector('[data-fixture-page="fast"]'), 'Slow response did not overwrite fast page.');
    const traces = runtime.diagnostics().traces;
    assert(traces.some((trace) => trace.destinationUrl.includes('/slow') && trace.status === 'aborted'),
      'Slow navigation was traced as aborted.');
  });

  await runCase('stylesheet failure detection before DOM commit', async () => {
    await runtime.navigate(`${BASE}/assets`, { source: 'acceptance-test' });
    const before = location.href;
    await expectNavigationFailure(runtime, 'style-failure');
    assert(location.href === before, 'Failed stylesheet did not commit destination history.');
    assertEnhancedPage();
  });

  await runCase('classic script failure detection', async () => {
    await expectNavigationFailure(runtime, 'script-failure');
    const trace = runtime.diagnostics().traces.at(-1);
    assert(trace?.scriptsFailed?.length >= 1 || trace?.assetsFailed?.length >= 1,
      'Script failure was captured in diagnostics.');
    await runtime.navigate(`${BASE}/assets`, { source: 'acceptance-recovery' });
    assertEnhancedPage();
  });

  await runCase('required page initializer failure', async () => {
    const error = await expectNavigationFailure(
      runtime,
      'missing-module',
      'SDSPA_PAGE_MODULE_MISSING',
    );
    assert(error.message.includes('not registered'), 'Missing module error is explicit.');
    await runtime.navigate(`${BASE}/assets`, { source: 'acceptance-recovery' });
  });

  await runCase('layout incompatibility detection', async () => {
    const before = location.href;
    await expectNavigationFailure(runtime, 'layout-mismatch', 'SDSPA_LAYOUT_MISMATCH');
    assert(location.href === before, 'Incompatible layout was not injected into current shell.');
  });

  await runCase('diagnostic trace completeness', async () => {
    const trace = runtime.diagnostics().traces.findLast((entry) => entry.status === 'success');
    assert(trace, 'A successful trace is available.');
    for (const key of [
      'navigationId',
      'sourceUrl',
      'destinationUrl',
      'responseStatus',
      'responseContentType',
      'responseMode',
      'sourceLayout',
      'destinationLayout',
      'assetsDiscovered',
      'assetsLoaded',
      'assetsReused',
      'assetsFailed',
      'scriptsExecuted',
      'initializersExecuted',
      'cleanupHooksExecuted',
      'navigationDuration',
    ]) {
      assert(Object.hasOwn(trace, key), `Trace contains '${key}'.`);
    }
  });

  console.table(RESULTS);
  return { ok: RESULTS.every((item) => item.status === 'passed'), results: [...RESULTS] };
}

window.runRawNodeSdspaAcceptance = runRawNodeSdspaAcceptance;
