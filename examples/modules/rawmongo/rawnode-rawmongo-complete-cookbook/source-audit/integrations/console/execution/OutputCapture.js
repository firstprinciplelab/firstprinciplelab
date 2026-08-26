'use strict';

// Compatibility entrypoint. The canonical implementation uses
// AsyncLocalStorage so simultaneous embedded commands cannot capture each
// other's process output.
export { OutputCapture, OutputCapture as default, writeUncaptured } from '../io/OutputCapture.js';
