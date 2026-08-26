#!/usr/bin/env node
'use strict';

import {
  access,
  readFile,
  readdir,
} from 'node:fs/promises';

import path from 'node:path';
import { spawn } from 'node:child_process';

const root = path.resolve(
  new URL('..', import.meta.url).pathname,
);

const required = [
  'app/Live/Examples/Nested/NestedRnvSimpleParent.js',
  'app/Live/Examples/Nested/NestedRnvSimpleChild.js',
  'app/Live/Examples/Nested/NestedRnvDashboard.js',
  'app/Live/Examples/Nested/NestedRnvStatsPanel.js',
  'app/Live/Examples/Nested/NestedRnvMetricCard.js',
  'app/Live/Examples/Nested/NestedRnvPublisher.js',
  'app/Live/Examples/Nested/NestedRnvSubscriber.js',
  'resources/views/live/examples/nested-rnv/simple-parent.rnv',
  'resources/views/live/examples/nested-rnv/simple-child.rnv',
  'resources/views/live/examples/nested-rnv/dashboard.rnv',
  'resources/views/live/examples/nested-rnv/stats-panel.rnv',
  'resources/views/live/examples/nested-rnv/metric-card.rnv',
  'resources/views/live/examples/nested-rnv/publisher.rnv',
  'resources/views/live/examples/nested-rnv/subscriber.rnv',
  'resources/assets/js/pages/nested-live-communication.js',
  'src/routes/http/nested-live-components.js',
];

for (const file of required) {
  await access(path.join(root, file));
}

const JavaScript = required.filter(
  (file) => file.endsWith('.js'),
);

for (const file of JavaScript) {
  await checkSyntax(path.join(root, file));
}

const contracts = [
  [
    'resources/views/live/examples/nested-rnv/simple-parent.rnv',
    "@liveChild(",
  ],
  [
    'resources/views/live/examples/nested-rnv/dashboard.rnv',
    "key: 'stats:' + $props.projectId",
  ],
  [
    'resources/views/live/examples/nested-rnv/stats-panel.rnv',
    "key: 'metric:' + metric.id",
  ],
  [
    'app/Live/Examples/Nested/NestedRnvSubscriber.js',
    "static listeners = {",
  ],
  [
    'resources/assets/js/pages/nested-live-communication.js',
    'RawNode.callOperation',
  ],
  [
    'resources/assets/js/pages/nested-live-communication.js',
    'RawNode.signal',
  ],
];

for (const [file, expected] of contracts) {
  const source = await readFile(
    path.join(root, file),
    'utf8',
  );

  if (!source.includes(expected)) {
    throw new Error(
      `Missing contract ${expected} in ${file}`,
    );
  }
}

process.stdout.write(
  `Nested RNV examples verified: `
  + `${required.length} files, `
  + `${JavaScript.length} JavaScript syntax checks.\n`,
);

function checkSyntax(file) {
  return new Promise((resolve, reject) => {
    const child = spawn(
      process.execPath,
      ['--check', file],
      {
        stdio: [
          'ignore',
          'ignore',
          'pipe',
        ],
      },
    );

    let error = '';

    child.stderr.on(
      'data',
      (chunk) => {
        error += chunk;
      },
    );

    child.once(
      'error',
      reject,
    );

    child.once(
      'close',
      (code) => {
        if (code === 0) {
          resolve();
          return;
        }

        reject(
          new Error(
            `Syntax check failed for ${file}\n${error}`,
          ),
        );
      },
    );
  });
}
