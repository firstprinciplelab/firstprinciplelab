'use strict';

import http from 'node:http';
import { pickIP } from "../utils/main.js";
import * as BodyParsers from "../body/index.js";
// import * as RawJWT from "../jwt/index.js";

// 🔥 FIX: Extend native class
export class Request extends http.IncomingMessage {
    constructor(socket) {
        super(socket);
        // Initialize State
        this.params = {};
        this._queryCache = null;
        this._bodyPromise = null;
        // 'app' and 'res' will be assigned in server.js
    }

    // --- Helpers ---
    async json(opts) { return BodyParsers.asJSON(this, opts); }
    async text(opts) { return BodyParsers.asText(this, opts); }
    async form(opts) { return BodyParsers.asForm(this, opts); }
    async buffer(opts = {}) {
        const limitBytes = opts.limit || 1024 * 1024;
        return BodyParsers.readStream(this, { limitBytes });
    }

    // --- Getters ---
    get body() {
        if (this._bodyPromise) return this._bodyPromise;
        const type = (this.headers['content-type'] || '').toLowerCase();
        if (type.includes('application/json')) this._bodyPromise = this.json();
        else if (type.includes('form')) this._bodyPromise = this.form();
        else this._bodyPromise = this.json(); 
        return this._bodyPromise;
    }

    get ip() {
        if (!this._ip) this._ip = pickIP(this, this.app?.config.trustProxy);
        return this._ip;
    }

    get query() {
        if (!this._queryCache) {
            const qIndex = this.url.indexOf('?');
            if (qIndex === -1) {
                this._queryCache = {};
            } else {
                const search = this.url.substring(qIndex);
                const params = new URLSearchParams(search);
                this._queryCache = Object.fromEntries(params);
            }
        }
        return this._queryCache;
    }

    // --- Session (Lazy) ---
    get session() {
        if (this._sessionCache) return this._sessionCache;
        if (!this.app?.sessionManager) return Promise.resolve({});

        this._sessionPromise = (async () => {
             const cookieHeader = this.headers.cookie || '';
             const result = await this.app.sessionManager.getSession(cookieHeader);
             this._sessionMeta = result; 
             this._sessionCache = result.session || {}; 
             return this._sessionCache;
        })();
        return this._sessionPromise;
    }

    async saveSession() {
        if (!this._sessionCache || !this.app?.sessionManager) return;
        const { id } = this._sessionMeta || {};
        const cookie = await this.app.sessionManager.commit(id, this._sessionCache);
        if (this.res && !this.res.headersSent) {
            this.res.setHeader('Set-Cookie', cookie);
        }
    }

    // --- JWT ---
    // get jwt() {
    //     return {
    //         verify: async (secret) => {
    //             const authHeader = this.headers.authorization;
    //             if (!authHeader || !authHeader.startsWith('Bearer ')) throw new Error('No Token');
    //             return RawJWT.verify(authHeader.split(' ')[1], secret);
    //         },
    //         sign: (p, s, o) => RawJWT.sign(p, s, o)
    //     };
    // }
}

export default { Request };