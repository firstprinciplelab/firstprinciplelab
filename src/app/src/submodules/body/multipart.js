'use strict';

import { EventEmitter } from "node:events";

export class MultipartParser extends EventEmitter {
    constructor(req) {
        super();
        this.req = req;
        try {
            this.boundary = this._getBoundary(req);
            // We search for "--boundary"
            this.separator = Buffer.from(`--${this.boundary}`);
        } catch (e) {
            this.boundary = null;
        }
        this.buffer = Buffer.alloc(0);
    }

    _getBoundary(req) {
        const ct = req.headers['content-type'] || "";
        const match = ct.match(/boundary=(?:"([^"]+)"|([^;]+))/i);
        if (!match) return null;
        return match[1] || match[2];
    }

    parse() {
        if (!this.boundary) {
            this.emit('error', new Error("No boundary found"));
            return;
        }

        this.req.on('data', (chunk) => {
            this.buffer = Buffer.concat([this.buffer, chunk]);
            this._scan();
        });

        this.req.on('end', () => {
            this._scan();
            this.emit('finish');
        });

        this.req.on('error', (err) => this.emit('error', err));
    }

    _scan() {
        let idx;
        // Search for the separator (e.g. "--abc")
        while ((idx = this.buffer.indexOf(this.separator)) !== -1) {
            // 'part' is everything before the separator
            const part = this.buffer.slice(0, idx);

            // Advance buffer past the separator
            this.buffer = this.buffer.slice(idx + this.separator.length);

            // Only process non-empty parts
            if (part.length > 0) {
                this._processPart(part);
            }
        }
    }

    _processPart(raw) {
        // A typical part chunk looks like:
        // [CRLF]Content-Disposition: ... [CRLF][CRLF]Body[CRLF]

        let start = 0;
        // Skip leading CRLF (2 bytes) if present
        if (raw.length >= 2 && raw[0] === 13 && raw[1] === 10) {
            start = 2;
        }

        // Find the Double CRLF that separates Headers from Body
        const headerEnd = raw.indexOf("\r\n\r\n", start);
        if (headerEnd === -1) return; // Incomplete or malformed

        // Extract Header String
        const headerRaw = raw.slice(start, headerEnd).toString();

        // Extract Body
        // The part ENDS with a CRLF before the boundary. We must strip it.
        let bodyEnd = raw.length;
        if (raw.length >= 2 && raw[raw.length - 2] === 13 && raw[raw.length - 1] === 10) {
            bodyEnd = raw.length - 2;
        }

        const contentRaw = raw.slice(headerEnd + 4, bodyEnd);

        // Regex for name and filename (Case Insensitive)
        const nameMatch = headerRaw.match(/name="([^"]+)"/i);
        const filenameMatch = headerRaw.match(/filename="([^"]+)"/i);

        if (nameMatch) {
            this.emit('file', {
                name: nameMatch[1],
                filename: filenameMatch ? filenameMatch[1] : null,
                data: contentRaw
            });
        }
    }
}
