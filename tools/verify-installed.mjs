#!/usr/bin/env node
'use strict';

// Compatibility entrypoint. tools/verify.mjs selects installed mode when --root is supplied.
await import('./verify.mjs');
