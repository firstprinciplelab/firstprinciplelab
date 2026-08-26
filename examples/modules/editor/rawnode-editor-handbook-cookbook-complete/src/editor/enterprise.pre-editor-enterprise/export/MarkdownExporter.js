const ESCAPE = /([\\`*_[\]<>#+.!|~-])/g;
const escapeText = (value) => String(value ?? '').replace(ESCAPE, '\\$1');
const safeUrl = (url) => {
  try {
    const value = new URL(String(url), 'https://rawnode.invalid');
    return ['http:', 'https:', 'mailto:', 'tel:'].includes(value.protocol) ? String(url) : '#';
  } catch {
    return '#';
  }
};

function applyMarks(text, marks = []) {
  let output = escapeText(text);
  for (const mark of marks) {
    const type = typeof mark === 'string' ? mark : mark.type;
    if (type === 'bold') output = `**${output}**`;
    else if (type === 'italic') output = `*${output}*`;
    else if (type === 'strike') output = `~~${output}~~`;
    else if (type === 'code') output = '`' + String(text ?? '').replace(/`/g, '\\`') + '`';
    else if (type === 'link') output = `[${output}](${safeUrl(mark.attrs?.href)})`;
  }
  return output;
}

export class MarkdownExporter {
  constructor({ unknownBlock = 'comment' } = {}) {
    this.unknownBlock = unknownBlock;
  }

  export(document) {
    return (document.blocks ?? []).map((block) => this.block(block, 0)).filter(Boolean).join('\n\n').trim() + '\n';
  }

  block(block, depth = 0) {
    const text = applyMarks(block.text ?? '', block.marks ?? []);
    const children = () => (block.children ?? []).map((child) => this.block(child, depth + 1)).filter(Boolean).join('\n\n');
    switch (block.type) {
      case 'paragraph': return text;
      case 'heading': return `${'#'.repeat(Math.max(1, Math.min(6, block.attrs?.level ?? 2)))} ${text}`;
      case 'blockquote': return (text || children()).split('\n').map((line) => `> ${line}`).join('\n');
      case 'codeBlock': return '```' + String(block.attrs?.language ?? '') + '\n' + String(block.text ?? '') + '\n```';
      case 'bulletList': return (block.children ?? []).map((child) => `- ${this.block(child, depth + 1)}`).join('\n');
      case 'orderedList': return (block.children ?? []).map((child, index) => `${(block.attrs?.start ?? 1) + index}. ${this.block(child, depth + 1)}`).join('\n');
      case 'listItem': return text || children();
      case 'taskItem': return `[${block.attrs?.checked ? 'x' : ' '}] ${text || children()}`;
      case 'image': {
        const title = block.attrs?.title ? ` "${String(block.attrs.title).replace(/"/g, '\\"')}"` : '';
        return `![${escapeText(block.attrs?.alt ?? '')}](${safeUrl(block.attrs?.src)}${title})`;
      }
      case 'horizontalRule': return '---';
      case 'hardBreak': return '  \n';
      case 'callout': return `> **${escapeText(block.attrs?.title ?? block.attrs?.tone ?? 'Note')}**\n> ${(children() || text).replace(/\n/g, '\n> ')}`;
      case 'details': return `<details>\n<summary>${escapeText(block.attrs?.summary ?? 'Details')}</summary>\n\n${children()}\n\n</details>`;
      case 'table': return this.table(block);
      case 'tableRow':
      case 'tableCell': return children() || text;
      default:
        return this.unknownBlock === 'text'
          ? (text || children())
          : `<!-- Unsupported RawNode Editor block: ${String(block.type).replace(/--/g, '')} -->`;
    }
  }

  table(block) {
    const rows = block.children ?? [];
    if (!rows.length) return '';
    const values = rows.map((row) => (row.children ?? []).map((cell) => String(cell.text ?? '').replace(/\|/g, '\\|')));
    const width = Math.max(...values.map((row) => row.length));
    const head = values[0].slice();
    while (head.length < width) head.push('');
    const separator = Array(width).fill('---');
    const line = (row) => `| ${row.concat(Array(Math.max(0, width - row.length)).fill('')).join(' | ')} |`;
    return [line(head), line(separator), ...values.slice(1).map(line)].join('\n');
  }
}
