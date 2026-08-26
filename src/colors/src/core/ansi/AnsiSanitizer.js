'use strict';

// Compatibility entry point. The canonical implementation lives in
// security/TerminalSecurityPolicy.js so every caller shares one policy model.
export {
  TerminalSecurityPolicy,
  TrustedAnsi,
  scanTerminalSequences,
  TerminalSecurityPolicy as default,
} from '../../security/TerminalSecurityPolicy.js';
