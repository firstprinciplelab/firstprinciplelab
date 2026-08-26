#!/usr/bin/env node
'use strict';

// Compatibility entrypoint. The canonical implementation lives in rollback.mjs.
await import('./rollback.mjs');
