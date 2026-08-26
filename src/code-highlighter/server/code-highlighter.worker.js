'use strict';

import { parentPort, workerData } from 'node:worker_threads';
import { CodeHighlighterManager } from '../CodeHighlighterManager.js';

if (!parentPort) throw new Error('Code Highlighter worker requires a parent port.');
const manager = new CodeHighlighterManager({ config: workerData?.config || {} });

parentPort.on('message', (message) => {
  if (message?.type !== 'highlight-code-block' || !message.id) return;
  try {
    const result = manager.highlightCodeBlock(message.source || '', message.options || {});
    parentPort.postMessage({ type: 'highlight-code-block:result', id: message.id, ok: true, result });
  } catch (error) {
    parentPort.postMessage({
      type: 'highlight-code-block:result',
      id: message.id,
      ok: false,
      error: {
        name: error?.name || 'Error',
        code: error?.code || null,
        status: error?.status || 500,
        message: error?.message || String(error),
        details: error?.details || null,
      },
    });
  }
});

process.once('exit', () => manager.close());
