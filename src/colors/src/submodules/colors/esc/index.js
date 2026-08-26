'use strict';

import { TerminalSecurityPolicy, scanTerminalSequences } from '../../../security/TerminalSecurityPolicy.js';

const DEFAULT_POLICY = new TerminalSecurityPolicy({
  mode: 'compat',
  allowTrustedAnsi: true,
  allowRelativeLinks: true,
  allowedLinkProtocols: ['http:', 'https:', 'mailto:', 'tel:', 'file:'],
});

function strip(value) {
  return scanTerminalSequences(String(value ?? '')).text;
}

function sanitize(value) {
  return strip(value);
}

function sanitizeStrict(value) {
  const policy = new TerminalSecurityPolicy({ mode: 'strict', blockBidiControls: true });
  return policy.sanitize(value);
}

function containsAnsi(value) {
  return scanTerminalSequences(String(value ?? '')).sequences.length > 0;
}

function osc8Link(text, url, enabled) {
  return DEFAULT_POLICY.hyperlink(text, url, enabled === true);
}

function explainSequences(value) {
  const source = String(value ?? '');
  return scanTerminalSequences(source).sequences.map((sequence) => ({
    ...sequence,
    seq: source.slice(sequence.index, sequence.index + Math.min(sequence.length, 24)) + (sequence.length > 24 ? '…' : ''),
  }));
}

export {
  strip,
  strip as stripAnsi,
  sanitize,
  sanitizeStrict,
  containsAnsi,
  osc8Link,
  explainSequences,
};

export default { strip, stripAnsi: strip, sanitize, sanitizeStrict, containsAnsi, osc8Link, explainSequences };
