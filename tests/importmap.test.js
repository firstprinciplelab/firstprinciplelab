'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';

import importMapConfig, {
  imports as configuredImports,
} from '../config/importmap.js';
import {
  ImportMapManager,
  ImportMapConfigurationError,
  ImportMapSecurityError,
  serializeImportMapForScript,
} from '../src/view/importmap/index.js';

test('enterprise config preserves legacy and canonical access paths', () => {
  assert.equal(importMapConfig['#ws'], '/assets/js/rawnode-ws/client/index.js');
  assert.equal(importMapConfig.imports['#ws'], '/assets/js/rawnode-ws/client/index.js');
  assert.equal(configuredImports['#router/'], '/assets/js/reactive/router/');
  assert.equal(Object.prototype.hasOwnProperty.call(configuredImports, '#router/*'), false);
});

test('manager compiles the configured browser map and resolves RawSocketClient entry', () => {
  const manager = new ImportMapManager(importMapConfig);
  try {
    const report = manager.doctor({ require: ['#ws', '#reactivity'] });
    assert.equal(report.ok, true);
    assert.ok(report.imports > 50);
    assert.equal(manager.resolve('#ws'), '/assets/js/rawnode-ws/client/index.js');
    assert.equal(
      manager.resolve('#ws-client-routing/ClientWsRouter.js'),
      '/assets/js/rawnode-ws/client/routing/ClientWsRouter.js',
    );
  } finally {
    manager.close();
  }
});

test('compatibility profile normalizes legacy wildcard syntax', () => {
  const manager = new ImportMapManager({
    profile: 'compat',
    baseUrl: 'https://rawnode.test/',
    imports: {
      '#router/*': '/assets/js/router/*',
    },
    security: {
      sameOrigin: true,
      allowedPrefixes: ['/assets/'],
    },
  });

  try {
    assert.equal(manager.resolve('#router/index.js'), '/assets/js/router/index.js');
    assert.ok(
      manager.compile().warnings.some((warning) => warning.code === 'IMPORTMAP_WILDCARD_NORMALIZED'),
    );
  } finally {
    manager.close();
  }
});

test('strict profile rejects legacy wildcard syntax', () => {
  assert.throws(
    () => new ImportMapManager({
      profile: 'strict',
      baseUrl: 'https://rawnode.test/',
      imports: {
        '#router/*': '/assets/js/router/*',
      },
      security: {
        allowedPrefixes: ['/assets/'],
      },
    }),
    (error) => error instanceof ImportMapConfigurationError
      && error.code === 'IMPORTMAP_WILDCARD_UNSUPPORTED',
  );
});

test('longest prefix and longest matching scope win during resolution', () => {
  const manager = new ImportMapManager({
    profile: 'production',
    baseUrl: 'https://rawnode.test/',
    imports: {
      '#pkg/': '/assets/pkg/',
      '#pkg/internal/': '/assets/pkg-internal/',
    },
    scopes: {
      '/admin/': {
        '#pkg/': '/assets/admin/pkg/',
      },
      '/admin/reports/': {
        '#pkg/': '/assets/admin/reports/pkg/',
      },
    },
    security: {
      allowedPrefixes: ['/assets/'],
    },
  });

  try {
    assert.equal(manager.resolve('#pkg/internal/a.js'), '/assets/pkg-internal/a.js');
    assert.equal(
      manager.resolve('#pkg/a.js', 'https://rawnode.test/admin/users'),
      '/assets/admin/pkg/a.js',
    );
    assert.equal(
      manager.resolve('#pkg/a.js', 'https://rawnode.test/admin/reports/daily'),
      '/assets/admin/reports/pkg/a.js',
    );
  } finally {
    manager.close();
  }
});

test('production policy rejects targets outside allowed asset prefixes', () => {
  assert.throws(
    () => new ImportMapManager({
      profile: 'production',
      baseUrl: 'https://rawnode.test/',
      imports: {
        '#private': '/private/internal.js',
      },
      security: {
        allowedPrefixes: ['/assets/'],
      },
    }),
    (error) => error instanceof ImportMapSecurityError
      && error.code === 'IMPORTMAP_TARGET_PREFIX_DENIED',
  );
});

test('production policy rejects unapproved external origins', () => {
  assert.throws(
    () => new ImportMapManager({
      profile: 'production',
      baseUrl: 'https://rawnode.test/',
      imports: {
        '#external': 'https://cdn.example.test/module.js',
      },
      security: {
        sameOrigin: true,
        allowedOrigins: [],
      },
    }),
    (error) => error instanceof ImportMapSecurityError
      && error.code === 'IMPORTMAP_TARGET_ORIGIN_DENIED',
  );
});

test('approved HTTPS external origins remain supported', () => {
  const manager = new ImportMapManager({
    profile: 'production',
    baseUrl: 'https://rawnode.test/',
    imports: {
      '#external': 'https://cdn.example.test/module.js',
    },
    security: {
      sameOrigin: true,
      allowedOrigins: ['https://cdn.example.test'],
    },
  });

  try {
    assert.equal(manager.resolve('#external'), 'https://cdn.example.test/module.js');
  } finally {
    manager.close();
  }
});

test('renderer adds CSP nonce, deterministic hash, and emits once per render state', () => {
  const manager = new ImportMapManager({
    profile: 'production',
    baseUrl: 'https://rawnode.test/',
    imports: {
      '#ws': '/assets/ws.js',
    },
    security: {
      allowedPrefixes: ['/assets/'],
    },
  });

  const state = { include() {} };

  try {
    const first = manager.render(null, {
      nonce: 'nonce-123',
      state,
      pretty: true,
    });
    const second = manager.render(null, {
      nonce: 'nonce-123',
      state,
      pretty: true,
    });

    assert.match(first, /type="importmap"/);
    assert.match(first, /nonce="nonce-123"/);
    assert.match(first, /data-rn-importmap-hash=/);
    assert.match(first, /"#ws": "\/assets\/ws\.js"/);
    assert.equal(second, '');
  } finally {
    manager.close();
  }
});

test('module-preload rendering resolves import-map specifiers and deduplicates', () => {
  const manager = new ImportMapManager({
    profile: 'production',
    baseUrl: 'https://rawnode.test/',
    imports: {
      '#ws': '/assets/ws.js',
    },
    preload: ['#ws'],
    resources: {
      '#ws': {
        integrity: 'sha384-example',
        crossorigin: 'anonymous',
      },
    },
    security: {
      allowedPrefixes: ['/assets/'],
    },
  });

  const state = {};

  try {
    const first = manager.renderPreloads(null, { state });
    const second = manager.renderPreloads(null, { state });

    assert.match(first, /rel="modulepreload"/);
    assert.match(first, /href="\/assets\/ws\.js"/);
    assert.match(first, /integrity="sha384-example"/);
    assert.equal(second, '');
  } finally {
    manager.close();
  }
});

test('script serialization neutralizes HTML parser breakouts', () => {
  const serialized = serializeImportMapForScript({
    imports: {
      '#x': '</script><script>alert(1)</script>',
    },
  });

  assert.equal(serialized.includes('</script>'), false);
  assert.match(serialized, /\\u003c\/script/);
});

test('console command surfaces expose doctor, list, and resolver results', async () => {
  const {
    ImportMapDoctorCommand,
    ImportMapListCommand,
    ImportMapResolveCommand,
  } = await import('../src/view/importmap/ImportMapCommands.js');

  const manager = new ImportMapManager({
    profile: 'production',
    baseUrl: 'https://rawnode.test/',
    imports: {
      '#ws': '/assets/ws.js',
    },
    security: {
      allowedPrefixes: ['/assets/'],
    },
  });

  const app = {
    resolve(key) {
      if (key === 'view.importmap') return manager;
      if (key === 'config') return { get: () => ['#ws'] };
      return null;
    },
  };

  try {
    const doctor = await new ImportMapDoctorCommand(app).handle();
    const list = await new ImportMapListCommand(app).handle({ map: true });
    const resolved = await new ImportMapResolveCommand(app).handle({ specifier: '#ws' });

    assert.equal(doctor.ok, true);
    assert.equal(list.map.imports['#ws'], '/assets/ws.js');
    assert.equal(resolved.resolved, '/assets/ws.js');
  } finally {
    manager.close();
  }
});

test('custom render attributes cannot override import-map type or inject event handlers', () => {
  const manager = new ImportMapManager({
    profile: 'production',
    baseUrl: 'https://rawnode.test/',
    imports: { '#ws': '/assets/ws.js' },
    security: { allowedPrefixes: ['/assets/'] },
  });

  try {
    const html = manager.render(null, {
      attributes: {
        type: 'text/javascript',
        src: '/evil.js',
        onload: 'alert(1)',
        'data-owner': 'rawnode',
      },
    });

    assert.match(html, /type="importmap"/);
    assert.match(html, /data-owner="rawnode"/);
    assert.equal(html.includes('src='), false);
    assert.equal(html.includes('onload='), false);
    assert.equal(html.includes('text/javascript'), false);
  } finally {
    manager.close();
  }
});

test('custom helper maps inherit the parent enterprise security policy', () => {
  const manager = new ImportMapManager({
    profile: 'production',
    baseUrl: 'https://rawnode.test/',
    imports: { '#ws': '/assets/ws.js' },
    security: {
      sameOrigin: true,
      allowedPrefixes: ['/assets/'],
      deniedSpecifiers: ['#private'],
    },
  });

  try {
    assert.throws(
      () => manager.render({
        imports: {
          '#private-module': '/assets/private.js',
        },
      }),
      (error) => error instanceof ImportMapSecurityError
        && error.code === 'IMPORTMAP_SPECIFIER_DENIED',
    );

    assert.throws(
      () => manager.render({
        imports: {
          '#outside': '/internal/outside.js',
        },
      }),
      (error) => error instanceof ImportMapSecurityError
        && error.code === 'IMPORTMAP_TARGET_PREFIX_DENIED',
    );
  } finally {
    manager.close();
  }
});
