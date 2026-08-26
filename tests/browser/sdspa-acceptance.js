/*
 * RawNode SDSPA browser acceptance suite.
 *
 * Register routes/sdspa-fixtures.js, open any documentation page, then load
 * this file in DevTools or include it on a local test-only page. Run:
 *
 *   await runRawNodeSdspaAcceptance();
 */
'use strict';

(() => {
  const BASE = '/docs/1.x/__sdspa-fixtures';

  class AcceptanceError extends Error {
    constructor(message, details = null) {
      super(message);
      this.name = 'RawNodeSdspaAcceptanceError';
      this.details = details;
    }
  }

  const assert = (condition, message, details = null) => {
    if (!condition) throw new AcceptanceError(message, details);
  };

  const path = () => window.location.pathname;
  const normalize = (value) => new URL(value, window.location.href).href;

  function countAssets(fragment, selector = '[href], [src]') {
    return [...document.querySelectorAll(selector)].filter((node) => {
      const value = node.getAttribute('href') || node.getAttribute('src') || '';
      return normalize(value).includes(fragment);
    }).length;
  }

  function duplicateAssets() {
    const values = [
      ...document.querySelectorAll('link[href], script[src]'),
    ].map((node) => {
      const kind = node.tagName.toLowerCase();
      const value = node.getAttribute('href') || node.getAttribute('src') || '';
      return `${kind}:${normalize(value)}`;
    });

    const counts = new Map();
    for (const value of values) counts.set(value, (counts.get(value) || 0) + 1);
    return [...counts.entries()].filter(([, count]) => count > 1);
  }

  function waitForEvent(name, predicate = () => true, timeoutMs = 8000) {
    return new Promise((resolve, reject) => {
      let timer;
      const finish = (error, value) => {
        clearTimeout(timer);
        document.removeEventListener(name, onEvent);
        if (error) reject(error);
        else resolve(value);
      };
      const onEvent = (event) => {
        try {
          if (!predicate(event)) return;
          finish(null, event);
        } catch (error) {
          finish(error);
        }
      };
      timer = setTimeout(
        () => finish(new AcceptanceError(`Timed out waiting for ${name}.`)),
        timeoutMs,
      );
      document.addEventListener(name, onEvent);
    });
  }

  function assertDocsEnhanced(label) {
    const article = document.querySelector('[data-docs-markdown-content]');
    assert(article, `${label}: Markdown article was not rendered.`);
    assert(
      article.querySelectorAll('table:not(.docs-table)').length === 0,
      `${label}: raw Markdown tables remain unenhanced.`,
    );
    assert(
      article.querySelectorAll('.docs-table-wrap table.docs-table').length > 0,
      `${label}: responsive table wrapper was not created.`,
    );
    assert(
      article.querySelectorAll('.docs-code-block, docs-code').length > 0
        || !article.querySelector('pre'),
      `${label}: code blocks were not enhanced.`,
    );
    assert(
      article.querySelectorAll('.docs-heading-anchor').length > 0,
      `${label}: heading permalink anchors were not created.`,
    );
  }

  async function expectFailure(runtime, url, code = null) {
    let error = null;
    try {
      await runtime.navigate(url, { source: 'acceptance-failure' });
    } catch (caught) {
      error = caught;
    }
    assert(error, `Expected SDSPA navigation to fail: ${url}`);
    if (code) {
      assert(
        error.code === code || String(error.message).includes(code),
        `Expected error code ${code}, received ${error.code || error.message}.`,
      );
    }
    return error;
  }

  async function run(options = {}) {
    const runtime = window.RawNode?.sdspa;
    assert(runtime?.navigate, 'RawNode SDSPA runtime is not available.');
    assert(Number(runtime.version || 0) >= 3, 'SDSPA runtime v3 or newer is required.');

    const report = {
      startedAt: new Date().toISOString(),
      tests: [],
      tracesBefore: runtime.diagnostics?.().traces?.length || 0,
    };
    const test = async (name, callback) => {
      const started = performance.now();
      try {
        const details = await callback();
        report.tests.push({ name, ok: true, durationMs: performance.now() - started, details });
      } catch (error) {
        report.tests.push({
          name,
          ok: false,
          durationMs: performance.now() - started,
          error: error.message,
          details: error.details || null,
        });
        throw error;
      }
    };

    const originalConfig = typeof structuredClone === 'function'
      ? structuredClone(runtime.config)
      : JSON.parse(JSON.stringify(runtime.config));

    runtime.configure({
      fallbackReload: false,
      trace: { enabled: true, console: options.traceConsole === true, historyLimit: 200 },
      assets: {
        waitForStyles: true,
        waitForCriticalImages: true,
        failFast: true,
      },
      lifecycle: { modulesRequired: true },
    });

    try {
      await test('asset page: CSS, classic JS, ESM mount, Markdown, image', async () => {
        const classicBefore = Number(window.__rnSdspaClassicExecutions || 0);
        const mountsBefore = Number(window.__rnSdspaFixtureState?.mounts || 0);

        await runtime.navigate(`${BASE}/assets`, { source: 'acceptance' });
        assert(path() === `${BASE}/assets`, 'Asset fixture URL was not committed.');
        assertDocsEnhanced('asset fixture');

        const cssValue = getComputedStyle(document.documentElement)
          .getPropertyValue('--rn-sdspa-fixture-ready').trim();
        assert(cssValue === '1', 'Page-specific stylesheet is not active.', { cssValue });
        assert(
          Number(window.__rnSdspaClassicExecutions || 0) === classicBefore + 1,
          'Classic page script did not execute exactly once.',
        );
        assert(
          Number(window.__rnSdspaFixtureState?.mounts || 0) === mountsBefore + 1,
          'ESM page module mount hook did not execute exactly once.',
        );
        assert(
          document.querySelector('#app')?.hasAttribute('data-rn-fixture-mounted'),
          'Page module did not mark the destination target.',
        );
        const image = document.querySelector('img[data-rn-critical]');
        assert(image?.complete && image.naturalWidth > 0, 'Critical image was not ready.');
        assert(
          countAssets('/assets/css/sdspa-fixture.css', 'link[href]') === 1,
          'Page stylesheet was duplicated.',
        );
        assert(
          countAssets('/assets/js/sdspa-fixtures/classic-script.js', 'script[src]') === 1,
          'Classic page script element was duplicated.',
        );
        assert(
          countAssets('/assets/js/sdspa-fixtures/page-module.js', 'script[src]') === 1,
          'Module page script element was duplicated.',
        );
        assert(
          document.querySelector('link[rel="preload"][href*="sdspa-fixture.css"]'),
          'Stylesheet preload was not reconciled.',
        );
        assert(
          document.querySelector('link[rel="modulepreload"][href*="page-module.js"]'),
          'Module preload was not reconciled.',
        );
        return { cssValue, classicBefore, mountsBefore };
      });

      await test('cleanup and neutral destination', async () => {
        const unmountsBefore = Number(window.__rnSdspaFixtureState?.unmounts || 0);
        await runtime.navigate(`${BASE}/plain`, { source: 'acceptance' });
        assert(path() === `${BASE}/plain`, 'Plain fixture URL was not committed.');
        assertDocsEnhanced('plain fixture');
        assert(
          Number(window.__rnSdspaFixtureState?.unmounts || 0) === unmountsBefore + 1,
          'Previous page module cleanup did not execute exactly once.',
        );
        assert(
          countAssets('/assets/css/sdspa-fixture.css', 'link[rel="stylesheet"]') === 0,
          'Page-scoped stylesheet leaked into the next page.',
        );
      });

      await test('destination-relative assets', async () => {
        await runtime.navigate(`${BASE}/relative-assets`, { source: 'acceptance' });
        assert(path() === `${BASE}/relative-assets`, 'Relative fixture URL was not committed.');
        assertDocsEnhanced('relative fixture');
        assert(
          countAssets('/assets/css/sdspa-fixture.css', 'link[rel="stylesheet"]') === 1,
          'Destination-relative stylesheet URL was not normalized.',
        );
        const image = document.querySelector('img[data-rn-critical]');
        assert(
          image?.src === `${window.location.origin}/assets/img/favicon/favicon.ico`,
          'Destination-relative image URL was not normalized.',
          { src: image?.src },
        );
      });

      await test('repeated navigation and duplicate prevention', async () => {
        for (let index = 0; index < 3; index += 1) {
          await runtime.navigate(`${BASE}/plain`, { source: 'acceptance-loop' });
          await runtime.navigate(`${BASE}/assets`, { source: 'acceptance-loop' });
          assertDocsEnhanced(`repeat ${index + 1}`);
        }
        const duplicates = duplicateAssets().filter(([key]) => (
          key.includes('sdspa-fixture') || key.includes('rawnode-docs')
        ));
        assert(duplicates.length === 0, 'Repeated navigation accumulated duplicate assets.', duplicates);
      });

      await test('rapid consecutive navigation and stale-response prevention', async () => {
        const slow = runtime.navigate(`${BASE}/slow-assets`, { source: 'acceptance-rapid' });
        const fast = runtime.navigate(`${BASE}/plain`, { source: 'acceptance-rapid' });
        const settled = await Promise.allSettled([slow, fast]);
        assert(path() === `${BASE}/plain`, 'A stale slow response overwrote the newer navigation.', settled);
        const traces = runtime.diagnostics().traces;
        assert(
          traces.some((entry) => entry.destinationUrl.includes('/slow-assets') && entry.status === 'aborted'),
          'Slow navigation was not recorded as aborted.',
        );
      });

      await test('browser back and forward', async () => {
        await runtime.navigate(`${BASE}/assets`, { source: 'acceptance-history' });
        await runtime.navigate(`${BASE}/plain`, { source: 'acceptance-history' });

        const backReady = waitForEvent(
          'rawnode:sdspa:page:ready',
          () => path() === `${BASE}/assets`,
        );
        history.back();
        await backReady;
        assertDocsEnhanced('history back');

        const forwardReady = waitForEvent(
          'rawnode:sdspa:page:ready',
          () => path() === `${BASE}/plain`,
        );
        history.forward();
        await forwardReady;
        assertDocsEnhanced('history forward');
      });

      await test('stylesheet failure before DOM commit', async () => {
        const titleBefore = document.querySelector('[data-docs-article] h1')?.textContent;
        await expectFailure(runtime, `${BASE}/style-failure`);
        const titleAfter = document.querySelector('[data-docs-article] h1')?.textContent;
        assert(titleAfter === titleBefore, 'Failed stylesheet navigation committed the destination DOM.');
      });

      await test('script failure is traced and recoverable', async () => {
        await expectFailure(runtime, `${BASE}/script-failure`);
        const trace = runtime.diagnostics().traces.at(-1);
        assert(trace?.scriptsFailed?.length > 0, 'Script failure was not recorded in diagnostics.', trace);
        await runtime.navigate(`${BASE}/plain`, { source: 'acceptance-recover' });
        assertDocsEnhanced('script failure recovery');
      });

      await test('missing required page module', async () => {
        await expectFailure(runtime, `${BASE}/missing-module`, 'SDSPA_PAGE_MODULE_MISSING');
        const trace = runtime.diagnostics().traces.at(-1);
        assert(trace?.initializersFailed?.length > 0, 'Missing module was not traced.', trace);
        await runtime.navigate(`${BASE}/plain`, { source: 'acceptance-recover' });
      });

      await test('layout incompatibility declaration', async () => {
        const url = new URL(`${BASE}/layout-mismatch`, window.location.origin);
        url.searchParams.set('__rawnode_sdspa', '1');
        const response = await fetch(url, {
          headers: {
            'X-RawNode-SDSPA': '1',
            'X-Requested-With': 'RawNodeSDSPA',
            Accept: 'text/html',
          },
          credentials: 'same-origin',
          cache: 'no-store',
        });
        const destinationLayout = response.headers.get('X-RawNode-SDSPA-Layout');
        assert(
          destinationLayout === 'rawnode.test.incompatible-layout',
          'Server did not declare the incompatible layout.',
          { destinationLayout },
        );
      });

      await test('final asset and listener stability', async () => {
        const duplicates = duplicateAssets();
        assert(duplicates.length === 0, 'Duplicate stylesheet or script elements remain.', duplicates);
        const diagnostics = runtime.diagnostics();
        assert(
          diagnostics.mountedModules.includes('docs'),
          'Docs page module is not mounted at the end of the suite.',
          diagnostics,
        );
      });

      report.ok = true;
      report.finishedAt = new Date().toISOString();
      report.diagnostics = runtime.diagnostics();
      console.info('[RawNode SDSPA Acceptance] Passed.', report);
      return report;
    } catch (error) {
      report.ok = false;
      report.finishedAt = new Date().toISOString();
      report.error = { name: error.name, message: error.message, details: error.details || null };
      report.diagnostics = runtime.diagnostics?.();
      console.error('[RawNode SDSPA Acceptance] Failed.', report);
      throw error;
    } finally {
      runtime.configure(originalConfig);
    }
  }

  window.runRawNodeSdspaAcceptance = run;
})();
