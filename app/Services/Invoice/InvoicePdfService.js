// app/Services/Invoice/InvoicePdfService.js

const PAGE_WIDTH = 595;
const PAGE_HEIGHT = 842;
const MARGIN = 44;

function ascii(value) {
  return String(value ?? '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\x20-\x7E]/g, '?');
}

function pdfEscape(value) {
  return ascii(value)
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)')
    .replace(/\r?\n/g, ' ');
}

function wrap(value, maxChars = 80) {
  const words = ascii(value).split(/\s+/).filter(Boolean);
  if (!words.length) return [''];
  const lines = [];
  let line = '';
  for (const word of words) {
    if (!line) {
      line = word;
      continue;
    }
    if ((line + ' ' + word).length <= maxChars) line += ` ${word}`;
    else {
      lines.push(line);
      line = word;
    }
  }
  if (line) lines.push(line);
  return lines;
}

function money(value, currency = 'RWF') {
  const amount = Number(value || 0);
  const code = String(currency || 'RWF').toUpperCase();
  try {
    return new Intl.NumberFormat('en-RW', {
      style: 'currency',
      currency: code,
      maximumFractionDigits: code === 'RWF' ? 0 : 2,
    }).format(amount);
  } catch {
    return `${code} ${amount.toLocaleString()}`;
  }
}

function dateText(value) {
  if (!value) return '-';
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return '-';
  return new Intl.DateTimeFormat('en-RW', {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
  }).format(date);
}

class PdfObjects {
  constructor() {
    this.objects = [null];
  }

  reserve() {
    this.objects.push(null);
    return this.objects.length - 1;
  }

  set(id, content) {
    this.objects[id] = Buffer.isBuffer(content) ? content : Buffer.from(String(content), 'binary');
  }

  add(content) {
    const id = this.reserve();
    this.set(id, content);
    return id;
  }

  build(rootId) {
    const chunks = [];
    const offsets = [0];
    let length = 0;
    const push = (chunk) => {
      const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk), 'binary');
      chunks.push(buffer);
      length += buffer.length;
    };

    push(Buffer.from('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n', 'binary'));

    for (let id = 1; id < this.objects.length; id += 1) {
      offsets[id] = length;
      push(`${id} 0 obj\n`);
      push(this.objects[id] || Buffer.from('<<>>', 'binary'));
      push('\nendobj\n');
    }

    const xrefOffset = length;
    push(`xref\n0 ${this.objects.length}\n`);
    push('0000000000 65535 f \n');
    for (let id = 1; id < this.objects.length; id += 1) {
      push(`${String(offsets[id]).padStart(10, '0')} 00000 n \n`);
    }
    push(`trailer\n<< /Size ${this.objects.length} /Root ${rootId} 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`);
    return Buffer.concat(chunks);
  }
}

function addText(commands, x, y, value, { size = 10, bold = false } = {}) {
  commands.push(`BT /${bold ? 'F2' : 'F1'} ${size} Tf 1 0 0 1 ${x.toFixed(2)} ${y.toFixed(2)} Tm (${pdfEscape(value)}) Tj ET`);
}

function addLine(commands, x1, y1, x2, y2, width = 0.7) {
  commands.push(`${width} w ${x1.toFixed(2)} ${y1.toFixed(2)} m ${x2.toFixed(2)} ${y2.toFixed(2)} l S`);
}

function addRectFill(commands, x, y, width, height, gray = 0.95) {
  commands.push(`${gray} g ${x} ${y} ${width} ${height} re f 0 g`);
}

function companyFrom(detail = {}) {
  return detail.company || {};
}

function invoiceFrom(detail = {}) {
  return detail.invoice || detail;
}

export default class InvoicePdfService {
  render(detail = {}) {
    const invoice = invoiceFrom(detail);
    const company = companyFrom(detail);
    const currency = invoice.currency || 'RWF';
    const items = Array.isArray(invoice.line_items) ? invoice.line_items : [];
    const pages = [];
    let commands = [];
    let y = PAGE_HEIGHT - MARGIN;

    const newPage = (continuation = false) => {
      if (commands.length) pages.push(commands);
      commands = [];
      y = PAGE_HEIGHT - MARGIN;
      addText(commands, MARGIN, y, company.name || 'Mama Africa VIP', { size: 18, bold: true });
      addText(commands, PAGE_WIDTH - MARGIN - 190, y, continuation ? 'INVOICE - CONTINUED' : 'INVOICE', { size: 16, bold: true });
      y -= 18;
      for (const line of [company.address, company.phone, company.email, company.tin ? `TIN: ${company.tin}` : ''].filter(Boolean)) {
        addText(commands, MARGIN, y, line, { size: 8 });
        y -= 11;
      }
      y -= 6;
      addLine(commands, MARGIN, y, PAGE_WIDTH - MARGIN, y, 1);
      y -= 20;
    };

    const tableHeader = () => {
      addRectFill(commands, MARGIN, y - 4, PAGE_WIDTH - (MARGIN * 2), 19, 0.92);
      addText(commands, MARGIN + 5, y + 1, 'Item', { size: 9, bold: true });
      addText(commands, 310, y + 1, 'Qty', { size: 9, bold: true });
      addText(commands, 360, y + 1, 'Unit Price', { size: 9, bold: true });
      addText(commands, 470, y + 1, 'Total', { size: 9, bold: true });
      y -= 22;
    };

    newPage(false);

    addText(commands, MARGIN, y, `Invoice #: ${invoice.invoice_number || invoice.id || '-'}`, { size: 10, bold: true });
    addText(commands, 350, y, `Issued: ${dateText(invoice.issue_date || invoice.issued_date)}`, { size: 9 });
    y -= 15;
    addText(commands, MARGIN, y, `Order: ${invoice.order_number || '-'}`, { size: 9 });
    addText(commands, 350, y, `Due: ${dateText(invoice.due_date)}`, { size: 9 });
    y -= 22;

    addText(commands, MARGIN, y, 'BILL TO', { size: 10, bold: true });
    y -= 14;
    for (const line of [
      invoice.client_name || 'Walk-in customer',
      invoice.client_email || '',
      invoice.client_phone || '',
      invoice.billing_address?.line1 || invoice.billing_address?.address || '',
      invoice.billing_address?.city || '',
    ].filter(Boolean)) {
      addText(commands, MARGIN, y, line, { size: 9 });
      y -= 12;
    }

    y -= 12;
    tableHeader();

    for (const item of items) {
      const nameLines = wrap(item.product_name || item.name || 'Item', 42);
      const descLines = wrap(item.description || item.sku || '', 42);
      const rowLines = Math.max(nameLines.length + (descLines[0] ? descLines.length : 0), 1);
      const rowHeight = Math.max(28, rowLines * 11 + 8);

      if (y - rowHeight < 125) {
        newPage(true);
        tableHeader();
      }

      let textY = y;
      for (const line of nameLines) {
        addText(commands, MARGIN + 5, textY, line, { size: 9, bold: true });
        textY -= 11;
      }
      for (const line of descLines.filter(Boolean)) {
        addText(commands, MARGIN + 5, textY, line, { size: 7 });
        textY -= 9;
      }
      addText(commands, 315, y, String(Number(item.quantity || 0)), { size: 9 });
      addText(commands, 360, y, money(item.unit_price, currency), { size: 9 });
      addText(commands, 470, y, money(item.line_total, currency), { size: 9 });
      y -= rowHeight;
      addLine(commands, MARGIN, y + 8, PAGE_WIDTH - MARGIN, y + 8, 0.35);
    }

    if (y < 190) newPage(true);
    y -= 8;
    const labelX = 365;
    const valueX = 470;
    const totalRows = [
      ['Subtotal', invoice.subtotal],
      ['Discount', invoice.discount_amount],
      ['Tax', invoice.tax_amount],
      ['Total', invoice.total],
      ['Paid', invoice.amount_paid],
      ['Balance Due', invoice.balance_due],
    ];
    for (const [label, value] of totalRows) {
      addText(commands, labelX, y, label, { size: label === 'Total' || label === 'Balance Due' ? 10 : 9, bold: label === 'Total' || label === 'Balance Due' });
      addText(commands, valueX, y, money(value, currency), { size: label === 'Total' || label === 'Balance Due' ? 10 : 9, bold: label === 'Total' || label === 'Balance Due' });
      y -= 15;
    }

    y -= 6;
    if (invoice.notes) {
      addText(commands, MARGIN, y, 'Notes', { size: 9, bold: true });
      y -= 13;
      for (const line of wrap(invoice.notes, 95).slice(0, 8)) {
        addText(commands, MARGIN, y, line, { size: 8 });
        y -= 11;
      }
    }
    if (invoice.terms) {
      y -= 4;
      addText(commands, MARGIN, y, 'Terms', { size: 9, bold: true });
      y -= 13;
      for (const line of wrap(invoice.terms, 95).slice(0, 8)) {
        addText(commands, MARGIN, y, line, { size: 8 });
        y -= 11;
      }
    }

    addText(commands, MARGIN, 42, company.footer || 'Thank you for your business.', { size: 8 });
    pages.push(commands);

    return this.buildPdf(pages);
  }

  buildPdf(pageCommands) {
    const pdf = new PdfObjects();
    const catalogId = pdf.reserve();
    const pagesId = pdf.reserve();
    const fontRegularId = pdf.add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
    const fontBoldId = pdf.add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>');
    const pageIds = [];

    for (const commands of pageCommands) {
      const stream = Buffer.from(`${commands.join('\n')}\n`, 'binary');
      const contentId = pdf.add(Buffer.concat([
        Buffer.from(`<< /Length ${stream.length} >>\nstream\n`, 'binary'),
        stream,
        Buffer.from('endstream', 'binary'),
      ]));
      const pageId = pdf.add(
        `<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 ${PAGE_WIDTH} ${PAGE_HEIGHT}] ` +
        `/Resources << /Font << /F1 ${fontRegularId} 0 R /F2 ${fontBoldId} 0 R >> >> ` +
        `/Contents ${contentId} 0 R >>`,
      );
      pageIds.push(pageId);
    }

    pdf.set(pagesId, `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageIds.length} >>`);
    pdf.set(catalogId, `<< /Type /Catalog /Pages ${pagesId} 0 R >>`);
    return pdf.build(catalogId);
  }
}

export { money as formatInvoiceMoney, dateText as formatInvoiceDate };
