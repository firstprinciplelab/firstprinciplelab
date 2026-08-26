'use strict';

// Minimal quoted-printable per RFC 2045 for utf-8 text
function encode(input) {
  const s = Buffer.isBuffer(input) ? input.toString('utf8') : String(input || '');
  const hex = (c) => '=' + c.charCodeAt(0).toString(16).toUpperCase().padStart(2, '0');
  const lines = [];
  for (const rawLine of s.replace(/\r\n/g, '\n').split('\n')) {
    let line = '';
    for (let i = 0; i < rawLine.length; i += 1) {
      const ch = rawLine[i];
      const code = ch.charCodeAt(0);
      const isPrintable =
        (code >= 33 && code <= 60) || (code >= 62 && code <= 126) || ch === ' ' || ch === '\t';
      if (isPrintable && ch !== '=')
        line += ch;
      else
        line += hex(ch);
      // soft wrap at 76 characters
      if (line.length >= 73) {
        lines.push(line + '=');
        line = '';
      }
    }
    // Trailing spaces/tabs must be encoded
    line = line.replace(/[ \t]+$/, (m) => m.split('').map(hex).join(''));
    lines.push(line);
  }
  return lines.join('\r\n');
}

module.exports = { encode };


