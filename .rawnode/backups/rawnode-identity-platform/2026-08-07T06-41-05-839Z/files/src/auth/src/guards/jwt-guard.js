import jwt from '#jwt';
import { Guard } from './guard.js';

function resolveMaybe(value) {
    return typeof value === 'function' ? value() : value;
}

function normalizeHeaderValue(v) {
    return Array.isArray(v) ? v[0] : v;
}

function getHeader(req, nameLower) {
    if (!req) return undefined;

    const name = String(nameLower).toLowerCase();

    // Optional Request wrapper API
    if (typeof req.getHeader === 'function') {
        try {
            return req.getHeader(name);
        } catch {
            // ignore
        }
    }

    const headers = req.headers && typeof req.headers === 'object' ? req.headers : null;
    if (!headers) return undefined;

    return headers[name];
}

function readCookie(cookieHeader, cookieName) {
    if (typeof cookieHeader !== 'string' || !cookieName) return undefined;

    const target = `${cookieName}=`;
    const idx = cookieHeader.indexOf(target);
    if (idx === -1) return undefined;

    let start = idx + target.length;
    let end = cookieHeader.indexOf(';', start);
    if (end === -1) end = cookieHeader.length;

    const raw = cookieHeader.slice(start, end).trim();
    if (!raw) return undefined;

    try {
        return decodeURIComponent(raw);
    } catch {
        return raw;
    }
}

function unwrapVerifyResult(result) {
    // RawNode jwt.verify can return { header, payload } when options.complete = true
    if (result && typeof result === 'object' && 'payload' in result) {
        return result.payload;
    }
    return result;
}

function isJwtAuthError(err) {
    const name = err?.name;
    if (!name) return false;

    return (
        name === 'JWTError' ||
        name === 'InvalidTokenError' ||
        name === 'InvalidHeaderError' ||
        name === 'InvalidPayloadError' ||
        name === 'InvalidSignatureError' ||
        name === 'InvalidAlgorithmError' ||
        name === 'InvalidKeyError' ||
        name === 'KeyNotFoundError' ||
        name === 'TokenExpiredError' ||
        name === 'NotBeforeError' ||
        name === 'InvalidClaimError' ||
        name === 'TokenRevokedError'
    );
}

function claimToString(payload, claim) {
    if (!payload || typeof payload !== 'object') return undefined;
    const v = payload[claim];
    if (v === undefined || v === null) return undefined;
    return typeof v === 'string' ? v : String(v);
}

function payloadAsUser(payload, idClaim) {
    if (!payload || typeof payload !== 'object') return null;

    const id =
        claimToString(payload, idClaim) ??
        claimToString(payload, 'sub') ??
        claimToString(payload, 'id');

    // Ensure `id` exists for downstream DX (Gate checks, views, etc.)
    if (id !== undefined && payload.id === undefined) {
        return { id, ...payload };
    }

    return payload;
}

/**
 * Stateless JWT guard.
 *
 * Defaults:
 * - reads token from Authorization: Bearer <token>
 * - verifies using `jwt` service from req.app if available, otherwise falls back to core #jwt with secret/key
 * - returns payload as "user" (fast path), unless lookupUser=true
 */
export class JwtGuard extends Guard {
    constructor(name, provider, req, options = {}) {
        super();

        this.name = name;
        this.provider = provider || null;
        this.req = req || null;
        this.options = options || {};

        this._resolved = false;
        this._userPromise = null;
        this.currentUser = null;
        this.currentPayload = null;
        this._token = null;

        // Token extraction
        this._headerName = String(this.options.tokenHeader || this.options.headerName || 'authorization').toLowerCase();
        this._cookieName = this.options.tokenCookie || this.options.cookieName || null;
        this._bearerPrefix = String(this.options.bearerPrefix || 'Bearer ');
        this._acceptBearer = this.options.acceptBearer !== false;
        this._acceptRaw = this.options.acceptRaw === true;

        // Payload -> user mapping
        this._idClaim = this.options.idClaim || this.options.subjectClaim || 'sub';
        this._lookupUser = this.options.lookupUser === true || this.options.lookup === true;
        this._fallbackToPayload = this.options.fallbackToPayload !== false;
        this._mapUser = typeof this.options.mapUser === 'function' ? this.options.mapUser : null;

        // Optional injected resolvers (from AuthManager deps)
        this._jwtResolver = this.options.jwt || null;     // () => jwt facade
        this._cacheResolver = this.options.cache || null; // () => cache instance

        // Fallback verify key (used only if no jwt facade is available)
        this._fallbackKey =
            this.options.verifyKey ||
            this.options.secret ||
            this.options.key ||
            this.options.publicKey ||
            this.options.appKey ||
            process.env.JWT_SECRET ||
            process.env.APP_KEY ||
            process.env.RAWNODE_APP_KEY ||
            null;

        // Verify defaults
        const v = this.options.verify || this.options.verifyOptions || this.options.jwtVerify || {};
        this._verifyBase = v && typeof v === 'object' ? { ...v } : {};
        if (this._verifyBase.nonBlocking === undefined) this._verifyBase.nonBlocking = true;
    }

    token() {
        return this._token;
    }

    payload() {
        return this.currentPayload;
    }

    async hasCredentials() {
        return !!this._extractToken();
    }

    async user() {
        if (this._resolved) return this.currentUser;
        if (this._userPromise) return await this._userPromise;

        this._userPromise = this._resolveUser().finally(() => {
            this._userPromise = null;
        });
        return await this._userPromise;
    }

    async _resolveUser() {
        this.currentUser = null;
        this.currentPayload = null;

        const token = this._extractToken();
        this._token = token;

        if (!token) {
            this._resolved = true;
            return null;
        }

        const payload = await this._verify(token);
        if (!payload) {
            this._resolved = true;
            return null;
        }

        this.currentPayload = payload;

        if (this._mapUser) {
            this.currentUser = (await this._mapUser(payload, { token, guard: this })) || null;
            this._resolved = true;
            return this.currentUser;
        }

        if (this._lookupUser && this.provider && typeof this.provider.retrieveById === 'function') {
            const id = claimToString(payload, this._idClaim);
            if (id !== undefined) {
                const u = await this.provider.retrieveById(id);
                if (u) {
                    this.currentUser = u;
                    this._resolved = true;
                    return u;
                }
            }
            if (!this._fallbackToPayload) {
                this._resolved = true;
                return null;
            }
        }

        // Fast path (default): treat payload as the "user"
        this.currentUser = payloadAsUser(payload, this._idClaim);
        this._resolved = true;
        return this.currentUser;
    }

    async validate(credentials = {}) {
        const token =
            credentials && typeof credentials === 'object' && typeof credentials.token === 'string'
                ? credentials.token
                : this._extractToken();

        if (!token) return false;

        const payload = await this._verify(token);
        return !!payload;
    }

    async setUser(user) {
        this._resolved = true;
        this._userPromise = null;
        this.currentUser = user || null;
        return this.currentUser;
    }

    forgetUser() {
        this._resolved = false;
        this._userPromise = null;
        this.currentUser = null;
        this.currentPayload = null;
        this._token = null;
        return this;
    }

    _extractToken() {
        const req = this.req;
        if (!req) return null;

        // 1) Authorization header
        const raw = normalizeHeaderValue(getHeader(req, this._headerName));
        if (typeof raw === 'string' && raw.length > 0) {
            const h = raw.trim();

            if (this._acceptBearer) {
                const p = this._bearerPrefix;

                if (h.length > p.length && h.slice(0, p.length).toLowerCase() === p.toLowerCase()) {
                    const t = h.slice(p.length).trim();
                    if (t) return t;
                }

                // fallback for "Bearer " (standard)
                if (h.length > 7 && h.slice(0, 7).toLowerCase() === 'bearer ') {
                    const t = h.slice(7).trim();
                    if (t) return t;
                }
            }

            if (this._acceptRaw) return h;
        }

        // 2) Cookie fallback (opt-in)
        if (this._cookieName) {
            const cookieHeader = normalizeHeaderValue(getHeader(req, 'cookie'));
            const c = readCookie(cookieHeader, this._cookieName);
            if (typeof c === 'string' && c.length > 0) return c;
        }

        return null;
    }

    _resolveJwtFacade() {
        const injected = resolveMaybe(this._jwtResolver);
        if (injected && typeof injected === 'object') return injected;

        const app = this.req && this.req.app;
        if (app && typeof app.resolve === 'function') {
            try {
                const facade = app.resolve('jwt');
                if (facade && typeof facade === 'object') return facade;
            } catch {
                // ignore
            }
        }

        return null;
    }

    _resolveCache() {
        const injected = resolveMaybe(this._cacheResolver);
        if (injected) return injected;

        const app = this.req && this.req.app;
        if (app && typeof app.resolve === 'function') {
            try {
                return app.resolve('cache');
            } catch {
                // ignore
            }
        }

        return null;
    }

    async _verify(token) {
        const facade = this._resolveJwtFacade();
        const cache = this._resolveCache();

        let verifyOptions = this._verifyBase;
        if (cache && verifyOptions.cache === undefined) {
            verifyOptions = { ...verifyOptions, cache };
        }

        try {
            if (facade && typeof facade.verify === 'function') {
                const decoded = await facade.verify(token, verifyOptions);
                return unwrapVerifyResult(decoded);
            }

            if (!this._fallbackKey) {
                throw new Error(
                    `[auth][jwt] Missing verification key/secret. Provide guards.${this.name}.secret (or .verifyKey/.publicKey) or set JWT_SECRET/APP_KEY.`
                );
            }

            const decoded = await jwt.verify(token, this._fallbackKey, verifyOptions);
            return unwrapVerifyResult(decoded);
        } catch (err) {
            if (isJwtAuthError(err)) return null;
            throw err;
        }
    }
}
