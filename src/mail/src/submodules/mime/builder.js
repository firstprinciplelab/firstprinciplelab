'use strict';

const { Readable, PassThrough } = require('stream');
const { boundary, messageId } = require('../util/ids');
const { encode: qpEncode } = require('./qp');
const { Base64EncodeStream } = require('./base64_stream');

function toHeader(name, value) {
  return `${name}: ${value}\r\n`;
}

function formatAddr({ name, address }) {
  if (name && name.length > 0) {
    // basic quoting
    const safe = name.replace(/"/g, '\\"');
    return `"${safe}" <${address}>`;
  }
  return address;
}

function joinAddrs(list) {
  return list.map(formatAddr).join(', ');
}

function asStreamFromString(s) {
  return Readable.from(Buffer.from(s, 'utf8'));
}

class MimeBuilder {
  constructor(mail) {
    this.mail = mail;
    this.domain = (mail.dkim && mail.dkim.domain) || 'localhost';
    this.messageId = mail.headers['Message-ID'] || messageId(this.domain);
    this.boundaries = {
      mixed: boundary('mixed'),
      related: boundary('related'),
      alt: boundary('alt')
    };
  }

  // returns { stream: Readable, messageId: string }
  build() {
    const pass = new PassThrough();

    // HEADERS
    const h = [];
    h.push(toHeader('Date', new Date().toUTCString()));
    h.push(toHeader('Message-ID', this.messageId));
    h.push(toHeader('MIME-Version', '1.0'));
    if (this.mail.headers) {
      for (const [k, v] of Object.entries(this.mail.headers)) {
        if (k.toLowerCase() === 'message-id') continue;
        h.push(toHeader(k, v));
      }
    }


    // h.push(toHeader('From', formatAddr(this.mail.from)));
    // if (this.mail.sender) h.push(toHeader('Sender', formatAddr(this.mail.sender)));
    // if (this.mail.replyTo) h.push(toHeader('Reply-To', formatAddr(this.mail.replyTo)));
    // if (this.mail.to.length) h.push(toHeader('To', joinAddrs(this.mail.to)));
    // if (this.mail.cc.length) h.push(toHeader('Cc', joinAddrs(this.mail.cc)));
    // if (this.mail.bcc.length) h.push(toHeader('Bcc', joinAddrs(this.mail.bcc)));
    // if (this.mail.subject) h.push(toHeader('Subject', this.mail.subject));

    //     h.push(toHeader('From', formatAddr(this.mail._from)));
    // if (this.mail._sender)  h.push(toHeader('Sender',   formatAddr(this.mail._sender)));
    // if (this.mail._replyTo) h.push(toHeader('Reply-To', formatAddr(this.mail._replyTo)));
    // if (Array.isArray(this.mail._to)  && this.mail._to.length)  h.push(toHeader('To',  joinAddrs(this.mail._to)));
    // if (Array.isArray(this.mail._cc)  && this.mail._cc.length)  h.push(toHeader('Cc',  joinAddrs(this.mail._cc)));
    // if (Array.isArray(this.mail._bcc) && this.mail._bcc.length) h.push(toHeader('Bcc', joinAddrs(this.mail._bcc)));
    // if (this.mail._subject) h.push(toHeader('Subject', this.mail._subject));


    h.push(toHeader('From', formatAddr(this.mail._from)));
if (this.mail._sender)  h.push(toHeader('Sender',   formatAddr(this.mail._sender)));
if (this.mail._replyTo) h.push(toHeader('Reply-To', formatAddr(this.mail._replyTo)));
if (Array.isArray(this.mail._to)  && this.mail._to.length)  h.push(toHeader('To',  joinAddrs(this.mail._to)));
if (Array.isArray(this.mail._cc)  && this.mail._cc.length)  h.push(toHeader('Cc',  joinAddrs(this.mail._cc)));
if (Array.isArray(this.mail._bcc) && this.mail._bcc.length) h.push(toHeader('Bcc', joinAddrs(this.mail._bcc)));
if (this.mail._subject) h.push(toHeader('Subject', this.mail._subject));



    const hasAttachments = this.mail.attachments.length > 0;
    const hasInline = this.mail.inlines.length > 0;


    // const hasText = typeof this.mail.text === 'string' && this.mail.text.length > 0;
    // const hasHtml = typeof this.mail.html === 'string' && this.mail.html.length > 0;


    const hasText = typeof this.mail._text === 'string' && this.mail._text.length > 0;
const hasHtml = typeof this.mail._html === 'string' && this.mail._html.length > 0;




    //     const hasText = typeof this.mail._text === 'string' && this.mail._text.length > 0;
    // const hasHtml = typeof this.mail._html === 'string' && this.mail._html.length > 0;


    // BODY STRUCTURE
    // Cases:
    // 1) alt only (text/html)
    // 2) related(html + inline) (optionally wrapped by mixed if attachments exist)
    // 3) mixed( alt or related, attachments... )
    // Decide top-level content type:
    let topType = null, topBoundary = null;

    if (hasAttachments) { topType = 'multipart/mixed'; topBoundary = this.boundaries.mixed; }
    else if (hasInline && hasHtml) { topType = 'multipart/related'; topBoundary = this.boundaries.related; }
    else if (hasText && hasHtml) { topType = 'multipart/alternative'; topBoundary = this.boundaries.alt; }

    if (topType) {
      h.push(toHeader('Content-Type', `${topType}; boundary="${topBoundary}"`));
    } else if (hasHtml) {
      h.push(toHeader('Content-Type', `text/html; charset=utf-8`));
      h.push(toHeader('Content-Transfer-Encoding', 'quoted-printable'));
    } else {
      h.push(toHeader('Content-Type', `text/plain; charset=utf-8`));
      h.push(toHeader('Content-Transfer-Encoding', 'quoted-printable'));
    }

    // write headers
    pass.write(h.join('') + '\r\n');

    // Helpers
    const writePartHeader = (stream, headers) => {
      for (const [k, v] of headers) stream.write(toHeader(k, v));
      stream.write('\r\n');
    };

    const writeTextPart = (stream) => {
      writePartHeader(stream, [
        ['Content-Type', 'text/plain; charset=utf-8'],
        ['Content-Transfer-Encoding', 'quoted-printable'],
      ]);
      //stream.write(qpEncode(this.mail.text || '') + '\r\n');
            // stream.write(qpEncode(this.mail._text || '') + '\r\n');

            stream.write(qpEncode(this.mail._text || '') + '\r\n');


    };

    const writeHtmlPart = (stream) => {
      writePartHeader(stream, [
        ['Content-Type', 'text/html; charset=utf-8'],
        ['Content-Transfer-Encoding', 'quoted-printable'],
      ]);
      //stream.write(qpEncode(this.mail.html || '') + '\r\n');
             // stream.write(qpEncode(this.mail._html || '') + '\r\n');

             stream.write(qpEncode(this.mail._html || '') + '\r\n');



    };

    const writeAttachment = (stream, a) => {
      const ctype = a.contentType || 'application/octet-stream';
      const disp = a.inline === true ? 'inline' : 'attachment';
      const headers = [
        ['Content-Type', `${ctype}${a.filename ? `; name="${a.filename}"` : ''}`],
        ['Content-Transfer-Encoding', 'base64'],
        ['Content-Disposition', `${disp}${a.filename ? `; filename="${a.filename}"` : ''}`],
      ];
      if (a.cid) headers.push(['Content-ID', `<${a.cid}>`]);
      writePartHeader(stream, headers);
      const b64 = new Base64EncodeStream(76);
      if (a.contentStream) {
        a.contentStream.pipe(b64).pipe(stream, { end: false });
        b64.on('end', () => { stream.write('\r\n'); });
      } else if (a.content) {
        Readable.from(a.content).pipe(b64).pipe(stream, { end: false });
        b64.on('end', () => { stream.write('\r\n'); });
      } else {
        stream.write('\r\n');
      }
      return b64;
    };

    // Emit body structure
    const endWith = (stream, boundaryStr) => {
      stream.write(`--${boundaryStr}--\r\n`);
    };

    const startPart = (stream, boundaryStr) => {
      stream.write(`--${boundaryStr}\r\n`);
    };

    const finalize = () => {
      pass.end();
    };

    // Compose according to structure:
    if (topType === null) {
      // Simple single-part
      if (hasHtml) writeHtmlPart(pass); else writeTextPart(pass);
      finalize();
      return { stream: pass, messageId: this.messageId };
    }

    // multipart top-level
    if (topType === 'multipart/mixed') {
      // first body: either alternative or related or single text/html
      if (hasInline && hasHtml) {
        startPart(pass, topBoundary);
        writePartHeader(pass, [['Content-Type', `multipart/related; boundary="${this.boundaries.related}"`]]);
        // related -> contains either alt or html + inlines
        // choose alt if text+html, else html-alone
        if (hasText && hasHtml) {
          startPart(pass, this.boundaries.related);
          writePartHeader(pass, [['Content-Type', `multipart/alternative; boundary="${this.boundaries.alt}"`]]);
          startPart(pass, this.boundaries.alt); writeTextPart(pass);
          startPart(pass, this.boundaries.alt); writeHtmlPart(pass);
          endWith(pass, this.boundaries.alt);
        } else if (hasHtml) {
          startPart(pass, this.boundaries.related); writeHtmlPart(pass);
        }
        // inlines
        for (const a of this.mail.inlines) {
          startPart(pass, this.boundaries.related);
          writeAttachment(pass, a);
        }
        endWith(pass, this.boundaries.related);
      } else if (hasText && hasHtml) {
        startPart(pass, topBoundary);
        writePartHeader(pass, [['Content-Type', `multipart/alternative; boundary="${this.boundaries.alt}"`]]);
        startPart(pass, this.boundaries.alt); writeTextPart(pass);
        startPart(pass, this.boundaries.alt); writeHtmlPart(pass);
        endWith(pass, this.boundaries.alt);
      } else if (hasHtml) {
        startPart(pass, topBoundary); writeHtmlPart(pass);
      } else {
        startPart(pass, topBoundary); writeTextPart(pass);
      }

      // attachments
      const pending = [];
      for (const a of this.mail.attachments) {
        startPart(pass, topBoundary);
        const b64 = writeAttachment(pass, a);
        if (b64) pending.push(new Promise((resolve, reject) => {
          b64.on('end', resolve).on('error', reject);
        }));
      }
      Promise.all(pending).then(() => { endWith(pass, topBoundary); finalize(); })
        .catch((e) => pass.destroy(e));
      return { stream: pass, messageId: this.messageId };
    }

    if (topType === 'multipart/related') {
      // related -> html + inline (and maybe alt before if text present)
      if (hasText && hasHtml) {
        startPart(pass, topBoundary);
        writePartHeader(pass, [['Content-Type', `multipart/alternative; boundary="${this.boundaries.alt}"`]]);
        startPart(pass, this.boundaries.alt); writeTextPart(pass);
        startPart(pass, this.boundaries.alt); writeHtmlPart(pass);
        endWith(pass, this.boundaries.alt);
      } else {
        startPart(pass, topBoundary); writeHtmlPart(pass);
      }
      for (const a of this.mail.inlines) { startPart(pass, topBoundary); writeAttachment(pass, a); }
      endWith(pass, topBoundary);
      finalize();
      return { stream: pass, messageId: this.messageId };
    }

    if (topType === 'multipart/alternative') {
      startPart(pass, topBoundary); writeTextPart(pass);
      startPart(pass, topBoundary); writeHtmlPart(pass);
      endWith(pass, topBoundary);
      finalize();
      return { stream: pass, messageId: this.messageId };
    }

    // fallback
    finalize();
    return { stream: pass, messageId: this.messageId };
  }
}

module.exports = { MimeBuilder, formatAddr, toHeader };


