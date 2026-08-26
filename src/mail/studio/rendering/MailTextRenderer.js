'use strict';

const { stripHtml } = require('../support');

class MailTextRenderer {
  render(input, options = {}) {
    let text = stripHtml(input);
    if (options.wrap !== false) text = wrap(text, options.width || 78);
    return text;
  }
}

function wrap(input, width) {
  const max = Math.max(20, Number(width) || 78);
  return String(input || '').split('\n').map((line) => {
    if (!line || line.length <= max || /^\s{2,}|^[-*]\s/.test(line)) return line;
    const words = line.split(/\s+/);
    const rows = [];
    let current = '';
    for (const word of words) {
      if (!current) current = word;
      else if (current.length + 1 + word.length <= max) current += ` ${word}`;
      else { rows.push(current); current = word; }
    }
    if (current) rows.push(current);
    return rows.join('\n');
  }).join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

module.exports = MailTextRenderer;
module.exports.MailTextRenderer = MailTextRenderer;
