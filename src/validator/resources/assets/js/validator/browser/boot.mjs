'use strict';
import { installBrowserValidator } from './index.mjs';
const config = globalThis.RawNodeValidatorConfig || globalThis.__RAWNODE_VALIDATOR_CONFIG__ || {};
export const runtime = installBrowserValidator(config);
async function start() { try { await runtime.start(document); } catch (error) { console.error('[RawNode Validator] browser boot failed', error); } }
if (typeof document !== 'undefined' && config.autoStart !== false) { if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true }); else queueMicrotask(start); }
export default runtime;
